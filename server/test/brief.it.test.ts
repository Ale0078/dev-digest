import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { PrBriefRecord, PrBriefResponse, type BriefInput, type ChatMessage } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import * as t from '../src/db/schema.js';

/**
 * PR brief (SPEC-02): read path, one `risk_brief` call over code-gathered facts, grounding,
 * input inventory, error mapping, one metadata log line. No LLM key, no network.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const GOOD = {
  summary: 'Reworks the core module.',
  risks: [
    {
      kind: 'logic',
      title: 'Core change',
      explanation: 'The core function changed.',
      severity: 'high',
      file_refs: ['src/core.ts:11-12'],
    },
  ],
  review_focus: [{ file: 'src/core.ts', line: 11, reason: 'Main change' }],
};

/** GitHub stub local to this test (the shared mock never fails and has no closing refs). */
class StubGitHub extends MockGitHubClient {
  closing: { owner: string; name: string; number: number }[] = [];
  override async listClosingIssues() {
    return this.closing;
  }
  override async getIssue(_r: { owner: string; name: string }, n: number) {
    if (n === 404) throw Object.assign(new Error('Not Found'), { status: 404 });
    return { number: n, title: `Issue ${n}`, body: `issue body ${n}`, state: 'open' };
  }
}

type Blast = Awaited<ReturnType<RepoIntel['getBlastRadius']>>;
const BLAST_DATA: Blast = {
  changedSymbols: [{ file: 'src/core.ts', name: 'run', kind: 'function' }],
  callers: [{ file: 'src/caller.ts', symbol: 'main', viaSymbol: 'run', line: 3, rank: 1 }],
  impactedEndpoints: ['GET /x'],
  degraded: true,
  reason: 'index_partial',
};
/** Partial index: `BlastService` reads it (and keeps the result's `degraded` flag). */
const INDEX_STATE = {
  status: 'partial',
  filesIndexed: 1,
  filesSkipped: 0,
  durationMs: 0,
  lastIndexedSha: 'sha1',
  indexerVersion: 2,
  updatedAt: new Date(0),
};

let seq = 0;

d('PR brief (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  let clone: string;
  let blast: Blast | Error = BLAST_DATA;
  const github = new StubGitHub();
  const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

  const db = () => pg.handle.db;

  async function mk(
    fixture: unknown = GOOD,
    opts: { secrets?: boolean; noLlm?: boolean; unconfiguredGithub?: boolean } = {},
  ) {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { BriefModelOutput: fixture } });
    const app = await buildApp({
      config: config(),
      db: db(),
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: '' }),
        ...(opts.noLlm ? {} : { llm: { openai: llm } }),
        ...(opts.secrets ? { secrets: new MockSecretsProvider({}) } : {}),
        ...(opts.unconfiguredGithub ? { secrets: new MockSecretsProvider({}) } : { github }),
        repoIntel: {
          getIndexState: async (repoId: string) => ({ repoId, ...INDEX_STATE }),
          getBlastRadius: async () => {
            if (blast instanceof Error) throw blast;
            return blast;
          },
        } as unknown as RepoIntel,
      },
    });
    apps.push(app);
    return { app, llm };
  }

  async function newPr(
    files: { path: string; patch: string | null; additions?: number; deletions?: number }[] | 'default' = 'default',
    over: Partial<typeof t.pullRequests.$inferInsert> = {},
    ws = workspaceId,
    repo = repoId,
  ) {
    const n = 100 + seq++;
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo,
        number: n,
        title: 'Rework core',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'sha-1',
        filesCount: 1,
        body: 'PR body text BODY_MARKER',
        ...over,
      })
      .returning();
    const list =
      files === 'default'
        ? [
            {
              path: 'src/core.ts',
              additions: 2,
              deletions: 0,
              patch: '@@ -1,2 +10,5 @@\n+const SECRET_MARKER = 1;\n+x',
            },
            { path: 'src/util.test.ts', additions: 3, deletions: 1, patch: '@@ -0,0 +1,3 @@\n+t' },
            { path: 'assets/logo.png', additions: 0, deletions: 0, patch: null },
          ]
        : files;
    if (list.length > 0) {
      await db()
        .insert(t.prFiles)
        .values(list.map((f) => ({ prId: pr!.id, additions: 0, deletions: 0, ...f })));
    }
    return pr!.id;
  }

  const userMsg = (llm: MockLLMProvider) => {
    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    return (calls[calls.length - 1]!.req as { messages: ChatMessage[] }).messages[1]!.content;
  };
  const structuredCalls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured');
  const inv = (inputs: BriefInput[], kind: string, ref: string) =>
    inputs.find((i) => i.kind === kind && i.ref === ref);

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    // Only the agents a test inserts may feed project-context documents.
    await db().update(t.agents).set({ enabled: false });
    const [repo] = await db()
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'app', fullName: 'acme/app', clonePath: null })
      .returning();
    repoId = repo!.id;
    clone = await mkdtemp(join(tmpdir(), 'dd-brief-'));
    await mkdir(join(clone, 'docs'), { recursive: true });
    await writeFile(join(clone, 'docs/a.md'), '# A doc\n');
    await writeFile(join(clone, 'docs/b.md'), '# B doc\n');
    await writeFile(join(clone, 'docs/c.md'), '# C doc\n');
    await writeFile(join(clone, 'docs/disabled.md'), '# Disabled\n');
    await writeFile(join(clone, 'docs/huge.md'), 'word '.repeat(12_000));
  });
  afterEach(async () => {
    blast = BLAST_DATA;
    github.closing = [];
    while (apps.length) await apps.pop()!.close();
  });
  afterAll(async () => {
    await pg?.stop();
    if (clone) await rm(clone, { recursive: true, force: true });
  });

  // ---- read path --------------------------------------------------------------------------

  it('GET: 200 with no brief and no LLM call (AC-1)', async () => {
    const { app, llm } = await mk();
    const pr = await newPr();
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null });
    expect(llm.calls).toHaveLength(0);
  });

  it('POST generates, stores with head SHA and metadata; GET returns the same without an LLM call (AC-2,4,5,6,35,NFR-1)', async () => {
    const { app, llm } = await mk();
    const pr = await newPr();
    const post = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(post.statusCode).toBe(200);
    const rec = PrBriefRecord.parse(post.json());
    expect(rec).toMatchObject({
      pr_id: pr,
      head_sha: 'sha-1',
      stale: false,
      provider: 'openai',
      model: 'gpt-4.1',
      attempts: 1,
      tokens_in: 100,
      tokens_out: 50,
      cost_usd: 0.001,
    });
    expect(rec.generation_ms).toBeGreaterThanOrEqual(0);
    expect(rec.summary).toBe('Reworks the core module.');
    expect(structuredCalls(llm)).toHaveLength(1);

    const get = await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` });
    expect(PrBriefResponse.parse(get.json()).brief).toEqual(rec);
    expect(structuredCalls(llm)).toHaveLength(1);

    // a second generation replaces the stored brief (one row)
    await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    const rows = await db().select().from(t.prBrief).where(eq(t.prBrief.prId, pr));
    expect(rows).toHaveLength(1);
  });

  it('uses the model of the risk_brief feature setting (AC-3)', async () => {
    const { app, llm } = await mk();
    const pr = await newPr();
    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { risk_brief: { provider: 'openai', model: 'gpt-x' } } },
    });
    expect(put.statusCode).toBe(200);
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(res.json().model).toBe('gpt-x');
    expect((structuredCalls(llm)[0]!.req as { model: string }).model).toBe('gpt-x');
    await db().delete(t.settings);
  });

  // ---- input content ----------------------------------------------------------------------

  it('sends file facts and hunk ranges, never diff body lines (AC-9, AC-10, NFR-2)', async () => {
    const { app, llm } = await mk();
    const pr = await newPr();
    await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    const msg = userMsg(llm);
    expect(msg).not.toContain('SECRET_MARKER');
    expect(msg).toContain('src/core.ts (+2 -0) [core] @@ +10,5');
    expect(msg).toContain('src/util.test.ts (+3 -1) [tests] @@ +1,3');
    expect(msg).toContain('assets/logo.png (+0 -0)');
    expect(msg).toContain('BODY_MARKER');
  });

  it('project docs: enabled agents in creation order, each path once, skills included, missing recorded (AC-11, AC-19)', async () => {
    const repoWithClone = (
      await db()
        .insert(t.repos)
        .values({ workspaceId, owner: 'acme', name: 'docs', fullName: 'acme/docs', clonePath: clone })
        .returning()
    )[0]!.id;
    const pr = await newPr('default', {}, workspaceId, repoWithClone);
    const mkAgent = async (name: string, createdAt: Date, enabled = true) =>
      (
        await db()
          .insert(t.agents)
          .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'p', enabled, createdAt })
          .returning()
      )[0]!.id;
    const [s] = await db()
      .insert(t.skills)
      .values({ workspaceId, name: `sk-${seq++}`, description: 'd', type: 'rubric', source: 'manual', body: 'b' })
      .returning();
    const second = await mkAgent('B-agent', new Date('2024-01-02'));
    const first = await mkAgent('A-agent', new Date('2024-01-01'));
    const off = await mkAgent('off-agent', new Date('2024-01-03'), false);
    await db().insert(t.agentSkills).values({ agentId: second, skillId: s!.id, order: 0, enabled: true });
    await db().insert(t.skillContextDocs).values({ skillId: s!.id, path: 'docs/c.md', order: 0 });
    await db().insert(t.agentContextDocs).values([
      { agentId: first, path: 'docs/a.md', order: 0 },
      { agentId: first, path: 'docs/b.md', order: 1 },
      { agentId: second, path: 'docs/b.md', order: 0 },
      { agentId: second, path: 'docs/missing.md', order: 1 },
      { agentId: off, path: 'docs/disabled.md', order: 0 },
    ]);
    try {
      const { app, llm } = await mk();
      const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
      expect(res.statusCode).toBe(200);
      const msg = userMsg(llm);
      const at = (p: string) => msg.indexOf(`source="${p}"`);
      expect(at('docs/a.md')).toBeGreaterThan(-1);
      expect(at('docs/a.md')).toBeLessThan(at('docs/b.md'));
      expect(at('docs/b.md')).toBeLessThan(at('docs/c.md'));
      expect(msg.split('source="docs/b.md"')).toHaveLength(2);
      expect(msg).not.toContain('disabled.md');
      const { inputs } = res.json();
      expect(inv(inputs, 'project_doc', 'docs/a.md')?.status).toBe('used');
      expect(inv(inputs, 'project_doc', 'docs/missing.md')).toMatchObject({
        status: 'missing',
        reason: 'Document not found in the clone',
      });
      expect(inv(inputs, 'project_doc', 'docs/disabled.md')).toBeUndefined();

      // no clone → every attached document is skipped with a reason (AC-19)
      const noClonePr = await newPr();
      const res2 = await app.inject({ method: 'POST', url: `/pulls/${noClonePr}/brief` });
      expect(inv(res2.json().inputs, 'project_doc', 'docs/a.md')).toMatchObject({
        status: 'missing',
        reason: 'Repository is not cloned',
      });
    } finally {
      await db().delete(t.agents).where(eq(t.agents.id, first));
      await db().delete(t.agents).where(eq(t.agents.id, second));
      await db().delete(t.agents).where(eq(t.agents.id, off));
      await db().delete(t.skills).where(eq(t.skills.id, s!.id));
    }
  });

  it('linked issues: closing refs first, failures recorded (AC-12, AC-18)', async () => {
    github.closing = [{ owner: 'acme', name: 'app', number: 99 }];
    const pr = await newPr('default', { body: 'Fixes #7 and #404' });
    const { app, llm } = await mk();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    const msg = userMsg(llm);
    expect(msg.indexOf('linked-issue:acme/app#99')).toBeGreaterThan(-1);
    expect(msg.indexOf('linked-issue:acme/app#99')).toBeLessThan(msg.indexOf('linked-issue:acme/app#7'));
    expect(msg).not.toContain('linked-issue:acme/app#404');
    const { inputs } = res.json();
    expect(inv(inputs, 'linked_issue', 'acme/app#99')?.status).toBe('used');
    expect(inv(inputs, 'linked_issue', 'acme/app#404')).toMatchObject({
      status: 'missing',
      reason: 'not found or no access',
    });

    // GitHub not configured
    const { app: app2 } = await mk(GOOD, { unconfiguredGithub: true });
    const res2 = await app2.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(inv(res2.json().inputs, 'linked_issue', 'acme/app#7')).toMatchObject({
      status: 'missing',
      reason: 'GitHub not configured',
    });
  });

  it('no issue reference → no linked_issue entry (inventory)', async () => {
    const pr = await newPr('default', { body: 'plain' });
    const { app } = await mk();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(res.json().inputs.filter((i: BriefInput) => i.kind === 'linked_issue')).toEqual([]);
  });

  // ---- missing / stale / degraded --------------------------------------------------------

  it('intent: missing, stale (labelled in the prompt), used (AC-15, AC-16)', async () => {
    const pr = await newPr();
    const { app, llm } = await mk();
    let res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(inv(res.json().inputs, 'intent', 'intent')).toMatchObject({ status: 'missing' });
    expect(userMsg(llm)).not.toContain('source="pr-intent"');

    await db().insert(t.prIntent).values({ prId: pr, intent: 'Do core', confidence: 'high', headSha: 'old-sha' });
    res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(inv(res.json().inputs, 'intent', 'intent')?.status).toBe('stale');
    expect(userMsg(llm)).toContain('STALE');

    await db().update(t.prIntent).set({ headSha: 'sha-1' }).where(eq(t.prIntent.prId, pr));
    res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(inv(res.json().inputs, 'intent', 'intent')?.status).toBe('used');
    expect(userMsg(llm)).not.toContain('STALE');
    // the stored brief carries no intent snapshot (Q5)
    expect(res.json().intent).toBeUndefined();
  });

  it('blast: missing with a reason, degraded with data (AC-17)', async () => {
    const pr = await newPr();
    blast = new Error('index exploded INTERNAL_DETAIL');
    const { app } = await mk();
    let res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    let b = inv(res.json().inputs, 'blast_radius', 'blast')!;
    expect(b).toMatchObject({ status: 'missing', reason: 'Blast radius could not be computed' });
    expect(JSON.stringify(res.json())).not.toContain('INTERNAL_DETAIL');

    blast = BLAST_DATA;
    res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    b = inv(res.json().inputs, 'blast_radius', 'blast')!;
    expect(b.status).toBe('degraded');
    // The brief stores no blast radius of its own; the Blast radius card reads GET /pulls/:id/blast.
    expect(res.json().blast).toBeUndefined();
  });

  // ---- budget -----------------------------------------------------------------------------

  it('over budget: documents are removed first and recorded as truncated (AC-13, AC-14, NFR-2)', async () => {
    const repoWithClone = (
      await db()
        .insert(t.repos)
        .values({ workspaceId, owner: 'acme', name: 'big', fullName: 'acme/big', clonePath: clone })
        .returning()
    )[0]!.id;
    const pr = await newPr('default', {}, workspaceId, repoWithClone);
    const [a] = await db()
      .insert(t.agents)
      .values({ workspaceId, name: 'big-agent', provider: 'openai', model: 'gpt-4.1', systemPrompt: 'p' })
      .returning();
    await db().insert(t.agentContextDocs).values([
      { agentId: a!.id, path: 'docs/huge.md', order: 0 },
      { agentId: a!.id, path: 'docs/a.md', order: 1 },
    ]);
    try {
      const { app, llm } = await mk();
      const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
      expect(res.statusCode).toBe(200);
      const { inputs } = res.json();
      expect(inv(inputs, 'project_doc', 'docs/a.md')).toMatchObject({
        status: 'truncated',
        reason: 'removed to fit the 8,000-token input budget',
      });
      expect(inv(inputs, 'pr_title', 'title')?.status).toBe('used');
      const msgs = (structuredCalls(llm)[0]!.req as { messages: ChatMessage[] }).messages;
      const total = msgs.reduce((n, m) => n + app.container.tokenizer.count(m.content), 0);
      expect(total).toBeLessThanOrEqual(8000);
    } finally {
      await db().delete(t.agents).where(eq(t.agents.id, a!.id));
    }
  });

  // ---- grounding --------------------------------------------------------------------------

  it('grounds the output: refs, focus lines, dedupe, caps (AC-21–26, NFR-3)', async () => {
    blast = BLAST_DATA;
    const risks = Array.from({ length: 10 }, (_, i) => ({
      kind: 'k',
      title: `r${i}`,
      explanation: 'e',
      severity: 'low',
      file_refs: [i === 1 ? 'invented.ts' : 'src/core.ts'],
    }));
    risks[0]!.file_refs = ['src/core.ts:11', 'invented.ts:3'];
    const fixture = {
      summary: 's',
      risks,
      review_focus: [
        { file: 'src/core.ts', line: 11, reason: 'ok' },
        { file: 'src/core.ts', line: 11, reason: 'dup' },
        { file: 'src/core.ts', line: 99, reason: 'outside hunks' },
        { file: 'invented.ts', line: 1, reason: 'invented' },
        { file: 'assets/logo.png', line: 5, reason: 'no hunks, kept' },
        { file: 'src/caller.ts', line: 3, reason: 'blast file, kept' },
      ],
    };
    const pr = await newPr();
    const { app } = await mk(fixture);
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    const body = res.json();
    expect(body.risks.risks).toHaveLength(8);
    expect(body.risks.risks[0].file_refs).toEqual(['src/core.ts:11']);
    expect(body.risks.risks.map((r: { title: string }) => r.title)).not.toContain('r1');
    expect(body.review_focus.map((f: { file: string; line: number }) => `${f.file}:${f.line}`)).toEqual([
      'src/core.ts:11',
      'assets/logo.png:5',
      'src/caller.ts:3',
    ]);
  });

  // ---- errors -----------------------------------------------------------------------------

  it('model output failing the contract → 502 naming the brief call; previous brief kept (AC-7, AC-27, NFR-8)', async () => {
    const pr = await newPr();
    const ok = await mk();
    const first = await ok.app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(first.statusCode).toBe(200);

    const { app } = await mk({ summary: 1 });
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.message).toContain('The brief model call (risk_brief) failed');
    const get = await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` });
    expect(get.json().brief).toEqual(first.json());
  });

  it('no API key → error naming Settings (AC-28)', async () => {
    const pr = await newPr();
    const { app, llm } = await mk(GOOD, { noLlm: true, secrets: true });
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.message).toBe('No API key for openai (risk_brief). Add it in Settings.');
    expect(llm.calls).toHaveLength(0);
  });

  it('PR with no changed files → 422 without an LLM call (AC-29)', async () => {
    const pr = await newPr([]);
    const { app, llm } = await mk();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect(res.statusCode).toBe(422);
    expect(llm.calls).toHaveLength(0);
  });

  it('PR of another workspace → 404 on GET and POST (AC-30)', async () => {
    const [ws2] = await db().insert(t.workspaces).values({ name: 'other' }).returning();
    const [repo2] = await db()
      .insert(t.repos)
      .values({ workspaceId: ws2!.id, owner: 'o', name: 'x', fullName: 'o/x' })
      .returning();
    const pr = await newPr('default', {}, ws2!.id, repo2!.id);
    const { app, llm } = await mk();
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` })).statusCode).toBe(404);
    expect(llm.calls).toHaveLength(0);
  });

  it('a stored brief of the old shape reads as no brief (AC-31, NFR-9)', async () => {
    const pr = await newPr();
    await db()
      .insert(t.prBrief)
      .values({ prId: pr, json: { intent: {}, blast: {}, risks: { risks: [] }, history: { history: [] } } });
    const { app } = await mk();
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null });
  });

  it('stale flag is true exactly when the head SHA moved (AC-33)', async () => {
    const pr = await newPr();
    const { app } = await mk();
    await app.inject({ method: 'POST', url: `/pulls/${pr}/brief` });
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` })).json().brief.stale).toBe(false);
    await db().update(t.pullRequests).set({ headSha: 'sha-2' }).where(eq(t.pullRequests.id, pr));
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr}/brief` });
    expect(res.json().brief).toMatchObject({ stale: true, head_sha: 'sha-1' });
  });

  // ---- logging ----------------------------------------------------------------------------

  it('writes exactly one metadata log line per request, without input text (AC-34, NFR-4)', async () => {
    const pr = await newPr();
    const { app } = await mk();
    const lines: unknown[] = [];
    const log = { info: (o: unknown) => lines.push(o) };
    await app.container.briefService.generate(workspaceId, pr, log);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      call: 'risk_brief',
      prId: pr,
      provider: 'openai',
      model: 'gpt-4.1',
      attempts: 1,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      outcome: 'ok',
    });
    expect((lines[0] as { estTokensIn: number }).estTokensIn).toBeGreaterThan(0);
    expect((lines[0] as { inputs: unknown[] }).inputs.length).toBeGreaterThan(0);
    const text = JSON.stringify(lines);
    for (const secret of ['SECRET_MARKER', 'BODY_MARKER', 'Rework core', 'Reworks the core module']) {
      expect(text).not.toContain(secret);
    }

    // a failed request writes one line too
    const { app: bad } = await mk({ summary: 1 });
    const failLines: unknown[] = [];
    await expect(
      bad.container.briefService.generate(workspaceId, pr, { info: (o) => failLines.push(o) }),
    ).rejects.toThrow();
    expect(failLines).toHaveLength(1);
    expect((failLines[0] as { outcome: string }).outcome).toBe('external_service_error');
  });
});
