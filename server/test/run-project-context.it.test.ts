import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import type { ChatMessage, Review } from '@devdigest/shared';

/**
 * Project Context (M5) in the review run path: documents are read fresh from the PR
 * repo's clone, ordered agent → skills, deduped, capped, wrapped as untrusted, and
 * recorded in the trace and Live Log.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW_FIXTURE: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };

/** Deterministic tokenizer: 1 token per 4 characters. */
const tokenizer = { count: (text: string) => Math.ceil(text.length / 4) };
const doc = (tokens: number, ch = 'x') => ch.repeat(tokens * 4);

/** Test-local LLM that parks the first completeStructured call until `release()`. */
class GatedLLM extends MockLLMProvider {
  private gate!: () => void;
  private opened = new Promise<void>((r) => (this.gate = r));
  entered!: () => void;
  readonly started = new Promise<void>((r) => (this.entered = r));
  release() {
    this.gate();
  }
  override async completeStructured<T>(req: Parameters<MockLLMProvider['completeStructured']>[0]) {
    this.entered();
    await this.opened;
    return super.completeStructured(req as never) as Promise<never>;
  }
}

class FailingLLM extends MockLLMProvider {
  override async completeStructured<T>(): Promise<never> {
    throw new Error('boom');
  }
}

let seq = 0;

d('project context in the review run path (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let base: string;
  let clone: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    base = await mkdtemp(join(tmpdir(), 'dd-runctx-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'specs'), { recursive: true });
    await mkdir(join(clone, 'docs'), { recursive: true });
    await writeFile(join(base, 'outside.md'), 'OUTSIDE SECRET');
    await symlink(join(base, 'outside.md'), join(clone, 'docs/evil.md'));
  });
  afterAll(async () => {
    await pg?.stop();
    if (base) await rm(base, { recursive: true, force: true });
  });

  const db = () => pg.handle.db;
  const write = (rel: string, text: string) => writeFile(join(clone, rel), text);

  async function setup(opts: { llm?: MockLLMProvider; clonePath?: string | null; repoIntel?: boolean } = {}) {
    const n = seq++;
    const llm = opts.llm ?? new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    const app = await buildApp({
      config: config(),
      db: db(),
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
        tokenizer,
      },
    });
    const [repo] = await db()
      .insert(t.repos)
      .values({
        workspaceId,
        owner: 'acme',
        name: `runctx-${n}`,
        fullName: `acme/runctx-${n}`,
        clonePath: opts.clonePath === undefined ? clone : opts.clonePath,
      })
      .returning();
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1000 + n,
        title: 'Context run',
        author: 'a',
        branch: 'feat/c',
        base: 'main',
        headSha: `sha${n}`,
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await db().insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });
    const agentId = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: `Ctx ${n}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'AGENT PROMPT' },
      })
    ).json().id as string;
    if (opts.repoIntel === false) {
      await db().update(t.agents).set({ repoIntel: false }).where(eq(t.agents.id, agentId));
    }
    return { app, llm, pr: pr!, agentId };
  }
  type Ctx = Awaited<ReturnType<typeof setup>>;

  async function skill(opts: { enabled?: boolean } = {}) {
    const n = seq++;
    const [s] = await db()
      .insert(t.skills)
      .values({
        workspaceId,
        name: `ctx-skill-${n}`,
        description: 'd',
        type: 'rubric',
        source: 'manual',
        body: 'b',
        enabled: opts.enabled ?? true,
      })
      .returning();
    return s!.id;
  }
  const attach = (c: Ctx, agentId: string, paths: string[]) =>
    c.app.inject({ method: 'PUT', url: `/agents/${agentId}/context`, payload: { paths } });
  const attachSkill = (c: Ctx, skillId: string, paths: string[]) =>
    c.app.inject({ method: 'PUT', url: `/skills/${skillId}/context`, payload: { paths } });

  async function start(c: Ctx) {
    const res = await c.app.inject({ method: 'POST', url: `/pulls/${c.pr.id}/review`, payload: { agentId: c.agentId } });
    expect(res.statusCode).toBe(200);
    return res.json().runs[0].run_id as string;
  }
  async function run(c: Ctx) {
    const runId = await start(c);
    const [row] = await waitForPrRuns(db(), c.pr.id, { expected: 1 });
    return { runId, status: row!.status };
  }
  const trace = async (c: Ctx, runId: string) =>
    (await c.app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
  const userMessages = (c: Ctx) =>
    c.llm.calls
      .filter((x) => x.method === 'completeStructured')
      .map((x) => ((x.req as { messages: ChatMessage[] }).messages.find((m) => m.role === 'user')!.content as string));
  const systemMessages = (c: Ctx) =>
    c.llm.calls
      .filter((x) => x.method === 'completeStructured')
      .map((x) => ((x.req as { messages: ChatMessage[] }).messages.find((m) => m.role === 'system')!.content as string));
  const ctxLines = (tr: { log: { msg: string }[] }) => tr.log.filter((l) => l.msg.startsWith('project context:'));

  it('injects agent docs then effective skill docs, deduped; records trace and ONE log line', async () => {
    await write('specs/a.md', '# A rules\n');
    await write('specs/b.md', '# B rules\n');
    await write('docs/c.md', '# C rules\n');
    await write('docs/d.md', '# D rules\n');
    await write('docs/off.md', '# OFF rules\n');
    const c = await setup();
    const sk1 = await skill();
    const sk2 = await skill();
    const skOff = await skill({ enabled: false });
    const skLinkOff = await skill();
    await attachSkill(c, sk1, ['docs/c.md', 'specs/a.md']);
    await attachSkill(c, sk2, ['docs/d.md']);
    await attachSkill(c, skOff, ['docs/off.md']);
    await attachSkill(c, skLinkOff, ['docs/off.md']);
    await db().insert(t.agentSkills).values([
      { agentId: c.agentId, skillId: sk1, order: 0 },
      { agentId: c.agentId, skillId: skOff, order: 1 },
      { agentId: c.agentId, skillId: sk2, order: 2 },
      { agentId: c.agentId, skillId: skLinkOff, order: 3, enabled: false },
    ]);
    await attach(c, c.agentId, ['specs/b.md', 'specs/a.md', 'specs/gone.md']);

    const { runId, status } = await run(c);
    expect(status).toBe('done');

    for (const user of userMessages(c)) {
      expect(user.match(/## Project context/g)).toHaveLength(1);
      const order = ['specs/b.md', 'specs/a.md', 'docs/c.md', 'docs/d.md'].map((p) => user.indexOf(`<untrusted source="${p}">`));
      expect(order.every((i) => i > -1)).toBe(true);
      expect([...order].sort((x, y) => x - y)).toEqual(order);
      expect(user.match(/<untrusted source="specs\/a\.md">/g)).toHaveLength(1);
      expect(user).not.toContain('OFF rules');
      expect(user).toContain('# B rules');
    }
    for (const system of systemMessages(c)) expect(system).toContain('cite the document path in its rationale');

    const tr = await trace(c, runId);
    expect(tr.specs_read).toEqual(['specs/b.md', 'specs/a.md', 'docs/c.md', 'docs/d.md']);
    expect(tr.specs_tokens.map((x: { path: string }) => x.path)).toEqual(tr.specs_read);
    expect(tr.specs_tokens.every((x: { tokens: number }) => x.tokens > 0)).toBe(true);
    expect(tr.specs_skipped).toEqual([{ path: 'specs/gone.md', reason: 'missing' }]);
    expect(tr.prompt_assembly.specs_tokens).toBe(tokenizer.count(tr.prompt_assembly.specs));
    expect(tr.prompt_assembly.specs).toContain('<untrusted source="specs/b.md">');

    const lines = ctxLines(tr);
    expect(lines).toHaveLength(1);
    expect(lines[0].msg).toMatch(/^project context: 4 docs · \d+ tok · skipped: specs\/gone\.md \(missing\)$/);
    await c.app.close();
  });

  it('a run without attachments has no project context, no log line, and the same LLM call count (NFR-1)', async () => {
    await write('specs/a.md', '# A rules\n');
    const plain = await setup();
    await run(plain);
    const withDocs = await setup();
    await attach(withDocs, withDocs.agentId, ['specs/a.md']);
    await run(withDocs);

    expect(userMessages(plain).every((u) => !u.includes('## Project context'))).toBe(true);
    expect(systemMessages(plain).every((s) => !s.includes('PROJECT CONTEXT'))).toBe(true);
    expect(withDocs.llm.calls.length).toBe(plain.llm.calls.length);
    const [pr] = await waitForPrRuns(db(), plain.pr.id, { expected: 1 });
    const tr = await trace(plain, pr!.id);
    expect(ctxLines(tr)).toHaveLength(0);
    expect(tr.specs_read).toEqual([]);
    expect(tr.specs_tokens).toBeNull();
    await plain.app.close();
    await withDocs.app.close();
  });

  it('injects the documents even when the agent has repo intel turned off', async () => {
    await write('specs/a.md', '# A rules\n');
    const c = await setup({ repoIntel: false });
    await attach(c, c.agentId, ['specs/a.md']);
    expect((await run(c)).status).toBe('done');
    expect(userMessages(c).every((u) => u.includes('## Project context') && u.includes('# A rules'))).toBe(true);
    await c.app.close();
  });

  it('skips missing / escaping / binary documents and finishes done with only the readable one', async () => {
    await write('specs/a.md', '# A rules\n');
    await write('specs/bin.md', 'a\0b');
    const c = await setup();
    await attach(c, c.agentId, ['specs/missing.md', 'docs/evil.md', 'specs/bin.md', 'specs/a.md']);
    const { runId, status } = await run(c);
    expect(status).toBe('done');
    const user = userMessages(c)[0]!;
    expect(user).toContain('# A rules');
    expect(user).not.toMatch(/OUTSIDE SECRET|specs\/missing\.md|docs\/evil\.md/);
    const tr = await trace(c, runId);
    expect(tr.specs_read).toEqual(['specs/a.md']);
    expect(tr.specs_skipped).toEqual([
      { path: 'specs/missing.md', reason: 'missing' },
      { path: 'docs/evil.md', reason: 'not_readable' },
      { path: 'specs/bin.md', reason: 'not_readable' },
    ]);
    await c.app.close();
  });

  it('runs without a block when the repo has no clone, and records not_cloned', async () => {
    const c = await setup({ clonePath: null });
    await attach(c, c.agentId, ['specs/a.md']);
    const { runId, status } = await run(c);
    expect(status).toBe('done');
    expect(userMessages(c).every((u) => !u.includes('## Project context'))).toBe(true);
    const tr = await trace(c, runId);
    expect(tr.specs_read).toEqual([]);
    expect(tr.specs_skipped).toEqual([{ path: 'specs/a.md', reason: 'not_cloned' }]);
    expect(ctxLines(tr)).toHaveLength(1);
    await c.app.close();
  });

  it('reads the current text of a document on every run (AC-48)', async () => {
    await write('specs/live.md', 'FIRST VERSION');
    const c = await setup();
    await attach(c, c.agentId, ['specs/live.md']);
    await run(c);
    await write('specs/live.md', 'SECOND VERSION');
    const second = await c.app.inject({ method: 'POST', url: `/pulls/${c.pr.id}/review`, payload: { agentId: c.agentId } });
    expect(second.statusCode).toBe(200);
    await waitForPrRuns(db(), c.pr.id, { expected: 2 });
    const users = userMessages(c);
    expect(users[0]).toContain('FIRST VERSION');
    expect(users[users.length - 1]).toContain('SECOND VERSION');
    await c.app.close();
  });

  it('truncates a 9,500-token document to 8,000 tokens with a notice, and drops documents over 24,000', async () => {
    await write('specs/huge.md', doc(9500, 'h'));
    await write('specs/p1.md', doc(8000, '1'));
    await write('specs/p2.md', doc(8000, '2'));
    await write('specs/p3.md', doc(8000, '3'));
    await write('specs/p4.md', doc(8000, '4'));

    const t1 = await setup();
    await attach(t1, t1.agentId, ['specs/huge.md']);
    const r1 = await run(t1);
    const tr1 = await trace(t1, r1.runId);
    expect(tr1.specs_tokens).toEqual([{ path: 'specs/huge.md', tokens: 8000 }]);
    expect(tr1.specs_skipped).toEqual([{ path: 'specs/huge.md', reason: 'truncated' }]);
    const user = userMessages(t1)[0]!;
    expect(user).toMatch(/truncat/i);
    expect(user.match(/h/g)!.length).toBeLessThan(8000 * 4 + 200);
    await t1.app.close();

    const t4 = await setup();
    await attach(t4, t4.agentId, ['specs/p1.md', 'specs/p2.md', 'specs/p3.md', 'specs/p4.md']);
    const r4 = await run(t4);
    const tr4 = await trace(t4, r4.runId);
    expect(tr4.specs_read).toEqual(['specs/p1.md', 'specs/p2.md', 'specs/p3.md']);
    expect(tr4.specs_skipped).toEqual([{ path: 'specs/p4.md', reason: 'over_limit' }]);
    expect(userMessages(t4)[0]).not.toContain('4444');
    const total = tr4.specs_tokens.reduce((n: number, x: { tokens: number }) => n + x.tokens, 0);
    expect(total).toBeLessThanOrEqual(24_000);
    await t4.app.close();
  });

  it('uses the attachments and text read at run start even if they change mid-run (AC-61)', async () => {
    await write('specs/mid.md', 'ORIGINAL TEXT');
    await write('specs/later.md', 'LATER TEXT');
    const gated = new GatedLLM('openai', { structured: REVIEW_FIXTURE });
    const c = await setup({ llm: gated });
    await attach(c, c.agentId, ['specs/mid.md']);
    const runId = await start(c);
    await gated.started;
    expect((await attach(c, c.agentId, ['specs/later.md'])).statusCode).toBe(200);
    await write('specs/mid.md', 'CHANGED TEXT');
    gated.release();
    const [row] = await waitForPrRuns(db(), c.pr.id, { expected: 1 });
    expect(row!.status).toBe('done');
    const user = userMessages(c)[0]!;
    expect(user).toContain('ORIGINAL TEXT');
    expect(user).not.toMatch(/CHANGED TEXT|LATER TEXT/);
    expect((await trace(c, runId)).specs_read).toEqual(['specs/mid.md']);
    await c.app.close();
  });

  it('a failed run stores an empty document list and null token fields (AC-71)', async () => {
    await write('specs/a.md', '# A rules\n');
    const c = await setup({ llm: new FailingLLM('openai', {}) });
    await attach(c, c.agentId, ['specs/a.md']);
    const { runId, status } = await run(c);
    expect(status).toBe('failed');
    const tr = await trace(c, runId);
    expect(tr.specs_read).toEqual([]);
    expect(tr.specs_tokens).toBeNull();
    expect(tr.specs_skipped).toBeNull();
    expect(tr.prompt_assembly.specs_tokens).toBeNull();
    await c.app.close();
  });

  it('returns a trace stored before this feature with null token fields (NFR-10)', async () => {
    const c = await setup();
    const [r] = await db()
      .insert(t.agentRuns)
      .values({ workspaceId, agentId: c.agentId, prId: c.pr.id, status: 'done' })
      .returning();
    await db().insert(t.runTraces).values({
      runId: r!.id,
      trace: {
        config: { agent: 'old', model: 'm', source: 'local' },
        stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' },
        prompt_assembly: { system: 's', user: 'u' },
        tool_calls: [],
        raw_output: '',
        memory_pulled: [],
        specs_read: ['specs/old.md'],
        log: [],
      },
    });
    const tr = await trace(c, r!.id);
    expect(tr.specs_read).toEqual(['specs/old.md']);
    expect(tr.specs_tokens).toBeNull();
    expect(tr.specs_skipped).toBeNull();
    expect(tr.prompt_assembly.specs_tokens).toBeNull();
    await c.app.close();
  });
});
