import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';

/**
 * Project Context (M5): document list/preview from a real temp clone, attachment
 * persistence for agents and skills, tenancy, path safety, "used by".
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const PUBLIC_API = '# Public API\n\n## Goals\nKeep it stable.\n';

let seq = 0;

d('project context routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let base: string;
  let clone: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;

    base = await mkdtemp(join(tmpdir(), 'dd-pctx-'));
    clone = join(base, 'clone');
    for (const dir of ['specs', 'docs', 'insights', 'guide', 'src', '.devdigest/specs', 'node_modules/x/docs', '.git/specs']) {
      await mkdir(join(clone, dir), { recursive: true });
    }
    await writeFile(join(clone, 'specs/public-api.md'), PUBLIC_API);
    await writeFile(join(clone, 'docs/deployment.md'), '# Deploy\n');
    await writeFile(join(clone, 'insights/x.md'), '# X\n');
    await writeFile(join(clone, 'guide/readme.md'), '# Not matched\n');
    await writeFile(join(clone, '.devdigest/specs/public-api.md'), '# Dot dir\n');
    await writeFile(join(clone, 'node_modules/x/docs/a.md'), '# n\n');
    await writeFile(join(clone, '.git/specs/b.md'), '# g\n');
    await writeFile(join(clone, 'specs/binary.md'), Buffer.from([0x23, 0x00, 0x01, 0xff]));
    await writeFile(join(clone, 'specs/big.md'), 'x'.repeat(1024 * 1024 + 1));
    await writeFile(join(clone, 'src/app.ts'), 'export const secretCode = 1;\n');
    await writeFile(join(base, 'outside.md'), 'OUTSIDE SECRET');
    await symlink(join(base, 'outside.md'), join(clone, 'specs/evil.md'));

    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (base) await rm(base, { recursive: true, force: true });
  });

  const db = () => pg.handle.db;

  async function repo(clonePath: string | null = clone, ws = workspaceId) {
    const n = seq++;
    const [r] = await db()
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name: `pctx-${n}`, fullName: `acme/pctx-${n}`, clonePath })
      .returning();
    return r!.id;
  }
  async function agent(ws = workspaceId) {
    const n = seq++;
    const [a] = await db()
      .insert(t.agents)
      .values({ workspaceId: ws, name: `pctx-agent-${n}`, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'p' })
      .returning();
    return a!.id;
  }
  async function skill(opts: { ws?: string; enabled?: boolean } = {}) {
    const n = seq++;
    const [s] = await db()
      .insert(t.skills)
      .values({
        workspaceId: opts.ws ?? workspaceId,
        name: `pctx-skill-${n}`,
        description: 'd',
        type: 'rubric',
        source: 'manual',
        body: 'b',
        enabled: opts.enabled ?? true,
      })
      .returning();
    return s!.id;
  }
  const get = (url: string) => app.inject({ method: 'GET', url });
  const put = (url: string, paths: unknown) => app.inject({ method: 'PUT', url, payload: { paths } });

  // ---- list ----------------------------------------------------------------------------

  it('lists exactly the matching documents with type, size, tokens, readable and roots', async () => {
    const repoId = await repo();
    const res = await get(`/repos/${repoId}/context`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.files.map((f: { path: string }) => f.path)).toEqual([
      '.devdigest/specs/public-api.md',
      'docs/deployment.md',
      'insights/x.md',
      'specs/big.md',
      'specs/binary.md',
      'specs/public-api.md',
    ]);
    expect(body.roots).toEqual(['**/{specs,docs,insights}/**/*.md']);
    expect(body.truncated).toBe(false);
    expect(typeof body.scanned_at).toBe('string');

    const by = Object.fromEntries(body.files.map((f: { path: string }) => [f.path, f]));
    expect(by['specs/public-api.md']).toMatchObject({
      type: 'specs',
      size: PUBLIC_API.length,
      readable: true,
      used_by: 0,
    });
    expect(by['specs/public-api.md'].tokens).toBeGreaterThan(0);
    expect(by['docs/deployment.md'].type).toBe('docs');
    expect(by['insights/x.md'].type).toBe('insights');
    expect(by['specs/binary.md']).toMatchObject({ readable: false, tokens: null });
    expect(by['specs/big.md']).toMatchObject({ readable: false, tokens: null });
    // node_modules/.git are excluded, the escaping symlink is never listed
    expect(JSON.stringify(body)).not.toMatch(/node_modules|\.git\/|evil/);
  });

  it('409 REPO_NOT_CLONED without a clone; 404 for another workspace', async () => {
    const noClone = await repo(null);
    const res = await get(`/repos/${noClone}/context`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('REPO_NOT_CLONED');

    const [other] = await db().insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const foreign = await repo(clone, other!.id);
    expect((await get(`/repos/${foreign}/context`)).statusCode).toBe(404);
    expect((await get(`/repos/${foreign}/context/file?path=specs/public-api.md`)).statusCode).toBe(404);
  });

  it('returns the first 2,000 paths and truncated:true for 2,001 matches', async () => {
    const big = await mkdtemp(join(tmpdir(), 'dd-pctx-many-'));
    try {
      await mkdir(join(big, 'docs'), { recursive: true });
      await Promise.all(
        Array.from({ length: 2001 }, (_, i) => writeFile(join(big, 'docs', `d${String(i).padStart(4, '0')}.md`), '# d\n')),
      );
      const res = await get(`/repos/${await repo(big)}/context`);
      const body = res.json();
      expect(body.files).toHaveLength(2000);
      expect(body.truncated).toBe(true);
      expect(body.files[0].path).toBe('docs/d0000.md');
      expect(body.files[1999].path).toBe('docs/d1999.md');
    } finally {
      await rm(big, { recursive: true, force: true });
    }
  });

  // ---- file ----------------------------------------------------------------------------

  it('returns the exact text of a listed document', async () => {
    const repoId = await repo();
    const res = await get(`/repos/${repoId}/context/file?path=specs/public-api.md`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ path: 'specs/public-api.md', content: PUBLIC_API });
    expect(res.json().tokens).toBeGreaterThan(0);
  });

  it('404 without file text for traversal, unlisted, symlink-escape and binary paths', async () => {
    const repoId = await repo();
    for (const path of ['../../.env', '../outside.md', 'src/app.ts', 'specs/evil.md', 'guide/readme.md', 'specs/binary.md', '/etc/passwd']) {
      const res = await get(`/repos/${repoId}/context/file?path=${encodeURIComponent(path)}`);
      expect(res.statusCode, path).toBe(404);
      expect(res.body).not.toMatch(/OUTSIDE SECRET|secretCode/);
    }
  });

  // ---- attachments ---------------------------------------------------------------------

  it('PUT stores the paths in the shown order and replaces the previous set (agent and skill)', async () => {
    const a = await agent();
    const s = await skill();
    expect((await put(`/agents/${a}/context`, ['specs/b.md', 'docs/a.md'])).json()).toEqual({
      paths: ['specs/b.md', 'docs/a.md'],
      inherited: [],
    });
    expect((await get(`/agents/${a}/context`)).json().paths).toEqual(['specs/b.md', 'docs/a.md']);
    expect((await put(`/agents/${a}/context`, ['docs/a.md'])).json().paths).toEqual(['docs/a.md']);

    expect((await put(`/skills/${s}/context`, ['docs/z.md', 'docs/y.md'])).json()).toEqual({
      paths: ['docs/z.md', 'docs/y.md'],
    });
    expect((await get(`/skills/${s}/context`)).json().paths).toEqual(['docs/z.md', 'docs/y.md']);
  });

  it('422 for an invalid body and stores nothing', async () => {
    const a = await agent();
    const s = await skill();
    await put(`/agents/${a}/context`, ['docs/keep.md']);
    await put(`/skills/${s}/context`, ['docs/keep.md']);
    const bad: unknown[] = [
      Array.from({ length: 51 }, (_, i) => `docs/f${i}.md`),
      ['/etc/a.md'],
      ['a/../b.md'],
      ['docs/a.txt'],
      ['docs/' + 'x'.repeat(500) + '.md'],
      ['docs/a.md', 'docs/a.md'],
    ];
    for (const paths of bad) {
      expect((await put(`/agents/${a}/context`, paths)).statusCode).toBe(422);
      expect((await put(`/skills/${s}/context`, paths)).statusCode).toBe(422);
    }
    expect((await get(`/agents/${a}/context`)).json().paths).toEqual(['docs/keep.md']);
    expect((await get(`/skills/${s}/context`)).json().paths).toEqual(['docs/keep.md']);
  });

  it('keeps the agent and skill version unchanged when only attachments are saved', async () => {
    const a = await agent();
    const s = await skill();
    await put(`/agents/${a}/context`, ['docs/a.md']);
    await put(`/skills/${s}/context`, ['docs/a.md']);
    const [ag] = await db().select().from(t.agents).where(eq(t.agents.id, a));
    const [sk] = await db().select().from(t.skills).where(eq(t.skills.id, s));
    expect([ag!.version, sk!.version]).toEqual([1, 1]);
  });

  it('404 for an agent or skill of another workspace (get and put)', async () => {
    const [other] = await db().insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const a = await agent(other!.id);
    const s = await skill({ ws: other!.id });
    for (const url of [`/agents/${a}/context`, `/skills/${s}/context`]) {
      expect((await get(url)).statusCode).toBe(404);
      expect((await put(url, ['docs/a.md'])).statusCode).toBe(404);
    }
    expect(await db().select().from(t.agentContextDocs).where(eq(t.agentContextDocs.agentId, a))).toEqual([]);
  });

  it('reports inherited documents in effective-skill order and "used by" counts direct + inherited agents', async () => {
    const repoId = await repo();
    const direct = await agent();
    const viaSkill = await agent();
    const viaDisabledSkill = await agent();
    const viaLinkOff = await agent();
    const sk = await skill();
    const skOff = await skill({ enabled: false });
    const sk2 = await skill();
    await put(`/skills/${sk}/context`, ['specs/public-api.md', 'docs/deployment.md']);
    await put(`/skills/${skOff}/context`, ['insights/x.md']);
    await put(`/skills/${sk2}/context`, ['insights/x.md']);
    await put(`/agents/${direct}/context`, ['specs/public-api.md']);
    await db().insert(t.agentSkills).values([
      { agentId: viaSkill, skillId: sk, order: 0 },
      { agentId: viaSkill, skillId: sk2, order: 1 },
      { agentId: viaDisabledSkill, skillId: skOff, order: 0 },
      { agentId: viaLinkOff, skillId: sk2, order: 0, enabled: false },
    ]);

    const inherited = (await get(`/agents/${viaSkill}/context`)).json();
    expect(inherited.paths).toEqual([]);
    expect(inherited.inherited.map((i: { path: string; skill_id: string }) => [i.path, i.skill_id])).toEqual([
      ['specs/public-api.md', sk],
      ['docs/deployment.md', sk],
      ['insights/x.md', sk2],
    ]);
    expect((await get(`/agents/${viaDisabledSkill}/context`)).json().inherited).toEqual([]);
    expect((await get(`/agents/${viaLinkOff}/context`)).json().inherited).toEqual([]);

    const list = (await get(`/repos/${repoId}/context`)).json();
    const used = Object.fromEntries(list.files.map((f: { path: string; used_by: number }) => [f.path, f.used_by]));
    expect(used['specs/public-api.md']).toBe(2); // direct + via sk
    expect(used['docs/deployment.md']).toBe(1); // via sk
    expect(used['insights/x.md']).toBe(1); // only viaSkill (sk2); disabled skill / off link do not count
  });

  it('deleting a skill or an agent removes its attachments', async () => {
    const a = await agent();
    const s = await skill();
    await put(`/skills/${s}/context`, ['docs/a.md']);
    await put(`/agents/${a}/context`, ['docs/b.md']);
    await db().insert(t.agentSkills).values({ agentId: a, skillId: s, order: 0 });
    expect((await get(`/agents/${a}/context`)).json().inherited).toHaveLength(1);

    expect((await app.inject({ method: 'DELETE', url: `/skills/${s}` })).statusCode).toBeLessThan(300);
    expect((await get(`/agents/${a}/context`)).json().inherited).toEqual([]);
    expect(await db().select().from(t.skillContextDocs).where(eq(t.skillContextDocs.skillId, s))).toEqual([]);

    expect((await app.inject({ method: 'DELETE', url: `/agents/${a}` })).statusCode).toBeLessThan(300);
    expect(await db().select().from(t.agentContextDocs).where(eq(t.agentContextDocs.agentId, a))).toEqual([]);
  });
});
