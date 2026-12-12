import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

/**
 * SPEC-03 eval pipeline over a real Postgres + the real Fastify app (mock LLM).
 * One `it` per Verify line of the spec. Every test that starts a run waits for a
 * terminal status before it ends (afterEach), so no background write outlives the pool.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const PATCH_A = '@@ -1,3 +1,4 @@\n line1\n+line2 new\n line3\n line4';
const PATCH_A_CHANGED = '@@ -1,3 +1,4 @@\n line1\n+CHANGED\n line3\n line4';
const DIFF_A = `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n${PATCH_A}`;

/** One grounded finding on src/a.ts line 2, so a must_find on line 2 is found. */
const REVIEW: Review = {
  verdict: 'comment',
  summary: 'ok',
  score: 70,
  findings: [
    {
      id: 'f1',
      severity: 'WARNING',
      category: 'bug',
      title: 'a finding',
      file: 'src/a.ts',
      start_line: 2,
      end_line: 2,
      rationale: 'because',
      confidence: 0.9,
    },
  ],
};

/** Test-local provider: delegates to a MockLLMProvider, can hold calls on a gate or fail on the n-th call. */
class FlakyLLM implements LLMProvider {
  readonly id = 'openai' as const;
  readonly inner = new MockLLMProvider('openai', { structured: REVIEW });
  failOnCall: number | null = null;
  private calls = 0;
  private gate: Promise<void> | null = null;
  private open: () => void = () => undefined;

  reset(): void {
    this.inner.calls.length = 0;
    this.failOnCall = null;
    this.calls = 0;
    this.gate = null;
  }
  hold(): void {
    this.gate = new Promise((resolve) => (this.open = resolve));
  }
  release(): void {
    this.open();
  }
  get log() {
    return this.inner.calls;
  }
  async listModels(): Promise<ModelInfo[]> {
    return this.inner.listModels();
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    return this.inner.complete(req);
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls += 1;
    if (this.gate) await this.gate;
    if (this.calls === this.failOnCall) throw new Error('provider exploded');
    return this.inner.completeStructured(req);
  }
  async embed(texts: string[]): Promise<number[][]> {
    return this.inner.embed(texts);
  }
}

let seq = 0;

d('SPEC-03 eval pipeline (Testcontainers pg, mock LLM)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  const llm = new FlakyLLM();

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF_A }),
        // No keys at all: only the injected openai mock can serve a run (AC-42 uses anthropic).
        secrets: new MockSecretsProvider({}),
        llm: { openai: llm },
      },
    });
  });

  afterEach(async () => {
    llm.release();
    await waitNoRunning();
    llm.reset();
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  // ---- helpers ---------------------------------------------------------------

  const db = () => pg.handle.db;

  async function api(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) {
    const res = await app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as any };
  }

  async function waitNoRunning(): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const rows = await db().select().from(t.evalRuns).where(eq(t.evalRuns.status, 'running'));
      if (rows.length === 0) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('an eval run stayed running');
  }

  async function waitForEvalRun(runId: string) {
    for (let i = 0; i < 200; i++) {
      const run = await api('GET', `/eval-runs/${runId}`);
      if (run.body.status !== 'running') return run.body;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('eval run did not finish');
  }

  async function makeAgent(provider: 'openai' | 'anthropic' = 'openai') {
    const n = seq++;
    const res = await api('POST', '/agents', {
      name: `Eval agent ${n}`,
      provider,
      model: 'gpt-test',
      system_prompt: 'AGENT PROMPT',
    });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  /** A PR with src/a.ts (patch) and src/b.ts (null patch). */
  async function makePr(wsId = workspaceId) {
    const n = seq++;
    const [repo] = await db()
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name: `eval-${n}`, fullName: `acme/eval-${n}` })
      .returning();
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId: wsId,
        repoId: repo!.id,
        number: 1000 + n,
        title: `PR title ${n}`,
        author: 'a',
        branch: 'feat/x',
        base: 'main',
        headSha: `sha${n}`,
        body: `PR body ${n}`,
      })
      .returning();
    await db().insert(t.prFiles).values([
      { prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH_A },
      { prId: pr!.id, path: 'src/b.ts', additions: 1, deletions: 0, patch: null },
    ]);
    return pr!;
  }

  /** A review of `agentId` (null = agent-less) with one finding; returns the finding id. */
  async function makeFinding(
    prId: string,
    agentId: string | null,
    opts: { file?: string; accepted?: boolean; dismissed?: boolean; wsId?: string } = {},
  ) {
    const [review] = await db()
      .insert(t.reviews)
      .values({ workspaceId: opts.wsId ?? workspaceId, prId, agentId, kind: 'review' })
      .returning();
    const [f] = await db()
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: opts.file ?? 'src/a.ts',
        startLine: 2,
        endLine: 2,
        severity: 'WARNING',
        category: 'bug',
        title: 'Finding title',
        rationale: 'r',
        confidence: 0.9,
        acceptedAt: opts.accepted ? new Date('2026-06-11T00:00:00Z') : null,
        dismissedAt: opts.dismissed ? new Date('2026-06-11T00:00:00Z') : null,
      })
      .returning();
    return f!.id;
  }

  const manualCase = (name: string, over: Record<string, unknown> = {}) => ({
    name,
    input_diff: DIFF_A,
    pr_title: 'Manual PR',
    pr_body: 'Manual body',
    expectations: [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }],
    ...over,
  });

  async function addCase(agentId: string, name = 'case', over: Record<string, unknown> = {}) {
    const res = await api('POST', `/agents/${agentId}/eval-cases`, manualCase(name, over));
    expect(res.status).toBe(200);
    return res.body.id as string;
  }

  const listCases = async (agentId: string) => (await api('GET', `/agents/${agentId}/eval-cases`)).body;

  // ---- AC-4..AC-10: from a finding -------------------------------------------

  it('accepted finding -> one confirmed must_find case on the finding file and lines (AC-4)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { accepted: true });

    const res = await api('POST', `/findings/${findingId}/eval-case`, { name: 'From accepted' });
    const list = await listCases(agentId);

    expect(res.status).toBe(200);
    expect(list.cases).toHaveLength(1);
    expect(list.cases[0]).toMatchObject({
      status: 'confirmed',
      source_finding_id: findingId,
      expectations: [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }],
    });
  });

  it('dismissed finding -> one draft must_not_flag case (AC-5)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { dismissed: true });

    const res = await api('POST', `/findings/${findingId}/eval-case`, { name: 'From dismissed' });
    const list = await listCases(agentId);

    expect(res.status).toBe(200);
    expect(list.cases[0]).toMatchObject({
      status: 'draft',
      expectations: [{ kind: 'must_not_flag', file: 'src/a.ts', start_line: 2, end_line: 2 }],
    });
  });

  it('freezes the PR diff, title and body in the case (AC-6)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { accepted: true });
    const created = await api('POST', `/findings/${findingId}/eval-case`, { name: 'Frozen' });

    await db().update(t.prFiles).set({ patch: PATCH_A_CHANGED }).where(eq(t.prFiles.prId, pr.id));
    await db().update(t.pullRequests).set({ title: 'Renamed', body: 'Changed' }).where(eq(t.pullRequests.id, pr.id));
    const after = await api('GET', `/eval-cases/${created.body.id}`);

    expect(after.body.input_diff).toContain('line2 new');
    expect(after.body.input_diff).not.toContain('CHANGED');
    expect(after.body.pr_title).toBe(pr.title);
    expect(after.body.pr_body).toBe(pr.body);
  });

  it('a finding on a file with a null patch gets 422 and stores no case (AC-7)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { accepted: true, file: 'src/b.ts' });

    const res = await api('POST', `/findings/${findingId}/eval-case`, { name: 'No patch' });
    const list = await listCases(agentId);

    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe("This finding's file is not in the stored diff");
    expect(list.cases).toHaveLength(0);
  });

  it('a second conversion of the same finding gets 409 with the first case id (AC-9)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { accepted: true });
    const first = await api('POST', `/findings/${findingId}/eval-case`, { name: 'One' });

    const second = await api('POST', `/findings/${findingId}/eval-case`, { name: 'Two' });
    const list = await listCases(agentId);

    expect(second.status).toBe(409);
    expect(second.body.error.details.existing_case_id).toBe(first.body.id);
    expect(list.cases).toHaveLength(1);
  });

  it('agent-less and deleted-agent findings get 422 and store no case (AC-10, Q4)', async () => {
    const pr = await makePr();
    const agentLess = await makeFinding(pr.id, null, { accepted: true });
    const deletedAgentId = await makeAgent();
    const orphan = await makeFinding(pr.id, deletedAgentId, { accepted: true });
    await api('DELETE', `/agents/${deletedAgentId}`);

    const a = await api('POST', `/findings/${agentLess}/eval-case`, { name: 'x' });
    const b = await api('POST', `/findings/${orphan}/eval-case`, { name: 'x' });
    const stored = await db().select().from(t.evalCases).where(eq(t.evalCases.sourceFindingId, agentLess));

    expect(a.status).toBe(422);
    expect(a.body.error.message).toBe('Findings without an agent cannot become eval cases');
    expect(b.status).toBe(422);
    expect(stored).toHaveLength(0);
  });

  it('a finding that is neither accepted nor dismissed gets 422', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId);

    const res = await api('POST', `/findings/${findingId}/eval-case`, { name: 'x' });

    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('Accept or dismiss the finding first');
  });

  it('GET /pulls/:id/reviews returns eval_case_id on the source finding only (AC-8 data)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const linked = await makeFinding(pr.id, agentId, { accepted: true });
    const other = await makeFinding(pr.id, agentId, { accepted: true });
    const created = await api('POST', `/findings/${linked}/eval-case`, { name: 'Linked' });

    const reviews = await api('GET', `/pulls/${pr.id}/reviews`);
    const all = reviews.body.flatMap((r: any) => r.findings) as { id: string; eval_case_id: string | null }[];

    expect(all.find((f) => f.id === linked)?.eval_case_id).toBe(created.body.id);
    expect(all.find((f) => f.id === other)?.eval_case_id).toBeNull();
  });

  // ---- AC-11: workspace isolation -------------------------------------------------

  it('every eval route answers 404 for ids of another workspace (AC-11)', async () => {
    const [ws2] = await db().insert(t.workspaces).values({ name: 'Other' }).returning();
    const [agent2] = await db()
      .insert(t.agents)
      .values({ workspaceId: ws2!.id, name: 'Foreign', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const [case2] = await db()
      .insert(t.evalCases)
      .values({
        workspaceId: ws2!.id,
        agentId: agent2!.id,
        ownerKind: 'agent',
        ownerId: agent2!.id,
        name: 'foreign case',
        inputDiff: DIFF_A,
        inputMeta: { pr_title: 't', pr_body: 'b' },
        expectedOutput: [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }],
        status: 'draft',
      })
      .returning();
    const [run2] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId: ws2!.id,
        agentId: agent2!.id,
        status: 'done',
        datasetVersion: 0,
        promptVersion: 1,
        provider: 'openai',
        model: 'm',
        configSnapshot: { provider: 'openai', model: 'm', system_prompt: 'p', prompt_version: 1, strategy: 'single-pass', skills: [] },
        casesSnapshot: [],
      })
      .returning();
    const pr2 = await makePr(ws2!.id);
    const finding2 = await makeFinding(pr2.id, agent2!.id, { accepted: true, wsId: ws2!.id });
    const body = manualCase('x');

    const results = await Promise.all([
      api('GET', `/agents/${agent2!.id}/eval-cases`),
      api('POST', `/agents/${agent2!.id}/eval-cases`, body),
      api('POST', `/findings/${finding2}/eval-case`, { name: 'x' }),
      api('GET', `/eval-cases/${case2!.id}`),
      api('PUT', `/eval-cases/${case2!.id}`, { name: 'x', expectations: body.expectations }),
      api('DELETE', `/eval-cases/${case2!.id}`),
      api('POST', `/eval-cases/${case2!.id}/confirm`),
      api('POST', `/agents/${agent2!.id}/eval-runs`),
      api('GET', `/agents/${agent2!.id}/eval-runs`),
      api('GET', `/eval-runs/${run2!.id}`),
    ]);

    expect(results.map((r) => r.status)).toEqual(Array(10).fill(404));
    const dash = await api('GET', '/eval/dashboard');
    expect(dash.body.agents.map((a: any) => a.agent_id)).not.toContain(agent2!.id);
    const still = await db().select().from(t.evalCases).where(eq(t.evalCases.id, case2!.id));
    expect(still).toHaveLength(1);
  });

  // ---- AC-13..AC-23: manual cases ---------------------------------------------------

  it('saves an edited name, expectations and notes (AC-13)', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);

    const put = await api('PUT', `/eval-cases/${id}`, {
      name: 'Renamed',
      notes: 'a note',
      expectations: [{ kind: 'must_not_flag', file: 'src/a.ts', start_line: 1, end_line: 3 }],
    });
    const got = await api('GET', `/eval-cases/${id}`);

    expect(put.status).toBe(200);
    expect(got.body).toMatchObject({
      name: 'Renamed',
      notes: 'a note',
      expectations: [{ kind: 'must_not_flag', file: 'src/a.ts', start_line: 1, end_line: 3 }],
    });
  });

  it('rejects invalid expectations with 422 and the field path, storing nothing (AC-15)', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);

    const res = await api('PUT', `/eval-cases/${id}`, {
      name: 'x',
      expectations: [{ kind: 'must_find', file: 'src/a.ts', start_line: 5, end_line: 3 }],
    });
    const got = await api('GET', `/eval-cases/${id}`);

    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('end_line');
    expect(got.body.name).toBe('case');
  });

  it('rejects an expectation file that is not in the case diff and names it (AC-16)', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);

    const res = await api('PUT', `/eval-cases/${id}`, {
      name: 'x',
      expectations: [{ kind: 'must_find', file: 'src/missing.ts', start_line: 1, end_line: 1 }],
    });
    const got = await api('GET', `/eval-cases/${id}`);

    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('src/missing.ts');
    expect(got.body.name).toBe('case');
  });

  it('confirms a draft case (AC-17)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { dismissed: true });
    const draft = await api('POST', `/findings/${findingId}/eval-case`, { name: 'Draft' });

    const res = await api('POST', `/eval-cases/${draft.body.id}/confirm`);

    expect(draft.body.status).toBe('draft');
    expect(res.body.status).toBe('confirmed');
  });

  it('deletes a case (AC-20)', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);

    const res = await api('DELETE', `/eval-cases/${id}`);
    const list = await listCases(agentId);

    expect(res.status).toBe(200);
    expect(list.cases).toHaveLength(0);
  });

  it('stores a manual case as confirmed (AC-21)', async () => {
    const agentId = await makeAgent();

    const id = await addCase(agentId, 'Manual');
    const list = await listCases(agentId);

    expect(list.cases).toHaveLength(1);
    expect(list.cases[0]).toMatchObject({ id, status: 'confirmed', name: 'Manual', pr_title: 'Manual PR' });
  });

  it('rejects a 600 KB diff and a non-diff text with 422 on input_diff (AC-22)', async () => {
    const agentId = await makeAgent();
    const big = `${DIFF_A}\n${'+x'.repeat(300 * 1024)}`;

    const tooBig = await api('POST', `/agents/${agentId}/eval-cases`, manualCase('big', { input_diff: big }));
    const notDiff = await api('POST', `/agents/${agentId}/eval-cases`, manualCase('text', { input_diff: 'just some text' }));
    const list = await listCases(agentId);

    expect(tooBig.status).toBe(422);
    expect(tooBig.body.error.details.field).toBe('input_diff');
    expect(notDiff.status).toBe(422);
    expect(notDiff.body.error.details.field).toBe('input_diff');
    expect(list.cases).toHaveLength(0);
  });

  it('raises the dataset version by 1 on create, edit, confirm and delete (AC-23)', async () => {
    const agentId = await makeAgent();
    const n = (await listCases(agentId)).dataset_version as number;
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { dismissed: true });

    const created = await api('POST', `/findings/${findingId}/eval-case`, { name: 'Draft' }); // draft -> +1
    await api('PUT', `/eval-cases/${created.body.id}`, { name: 'Edited', expectations: created.body.expectations }); // +1
    await api('POST', `/eval-cases/${created.body.id}/confirm`); // +1
    await api('DELETE', `/eval-cases/${created.body.id}`); // +1

    expect((await listCases(agentId)).dataset_version).toBe(n + 4);
  });

  it('does not raise the dataset version when confirming an already confirmed case', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);
    const before = (await listCases(agentId)).dataset_version as number;

    await api('POST', `/eval-cases/${id}/confirm`);

    expect((await listCases(agentId)).dataset_version).toBe(before);
  });

  // ---- AC-27..AC-45: runs ---------------------------------------------------------------

  it('snapshots only the confirmed cases with the dataset version, config and cost (AC-27, 28, 29, 44)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId, 'c1');
    await addCase(agentId, 'c2');
    await addCase(agentId, 'c3');
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { dismissed: true });
    await api('POST', `/findings/${findingId}/eval-case`, { name: 'draft one' });
    const version = (await listCases(agentId)).dataset_version as number;

    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    const run = await waitForEvalRun(start.body.run_id);

    expect(start.status).toBe(200);
    expect(run.status).toBe('done');
    expect(run.results.map((r: any) => r.case_name)).toEqual(['c1', 'c2', 'c3']);
    expect(run.dataset_version).toBe(version);
    expect(run.config).toMatchObject({
      provider: 'openai',
      model: 'gpt-test',
      system_prompt: 'AGENT PROMPT',
      prompt_version: 1,
      strategy: 'single-pass',
      skills: [],
    });
    expect(run.provider).toBe('openai');
    expect(run.model).toBe('gpt-test');
    expect(run.metrics.recall).toBe(1);
    expect(run.cost_usd).toBeCloseTo(0.003);
  });

  it('records a null cost when a scored case cost is unknown (AC-44)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId);
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId,
        status: 'done',
        datasetVersion: 0,
        promptVersion: 1,
        provider: 'openai',
        model: 'm',
        configSnapshot: { provider: 'openai', model: 'm', system_prompt: 'p', prompt_version: 1, strategy: 'single-pass', skills: [] },
        casesSnapshot: [],
        costUsd: null,
      })
      .returning();

    const run = await api('GET', `/eval-runs/${row!.id}`);

    expect(run.body.cost_usd).toBeNull();
  });

  it('runs each case on its own diff and PR text with no repo map or callers (AC-30, NFR-2)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId, 'c1', { pr_title: 'Title One', pr_body: 'Body One' });
    await addCase(agentId, 'c2', { pr_title: 'Title Two', pr_body: 'Body Two' });
    await addCase(agentId, 'c3', { pr_title: 'Title Three', pr_body: 'Body Three' });

    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(start.body.run_id);
    const structured = llm.log.filter((c) => c.method === 'completeStructured');
    const prompt = JSON.stringify((structured[0]!.req as StructuredRequest<unknown>).messages);

    expect(structured).toHaveLength(3);
    expect(prompt).toContain('line2 new');
    expect(prompt).toContain('Title One');
    expect(prompt).toContain('Body One');
    expect(prompt).not.toContain('Callers of changed symbols');
    expect(prompt).not.toContain('Repo skeleton');
  });

  it('keeps a run and its per-case results after a snapshot case is deleted (AC-32)', async () => {
    const agentId = await makeAgent();
    const caseId = await addCase(agentId, 'doomed');
    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(start.body.run_id);

    await api('DELETE', `/eval-cases/${caseId}`);
    const run = await api('GET', `/eval-runs/${start.body.run_id}`);

    expect(run.body.results).toHaveLength(1);
    expect(run.body.results[0]).toMatchObject({ case_name: 'doomed', case_id: null, status: 'passed' });
  });

  it('stores a result with a null case id when the case is deleted while the run is in flight', async () => {
    const agentId = await makeAgent();
    const doomed = await addCase(agentId, 'doomed');
    llm.hold();
    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await api('DELETE', `/eval-cases/${doomed}`);
    llm.release();
    const run = await waitForEvalRun(start.body.run_id);

    // Expected: the run is not failed and the deleted case is still listed by name.
    expect(['done', 'partial']).toContain(run.status);
    expect(run.results).toHaveLength(1);
    expect(run.results[0]).toMatchObject({ case_name: 'doomed', case_id: null });
  });

  it('shows each case result of the latest done run in the case list', async () => {
    const agentId = await makeAgent();
    await addCase(agentId, 'c1');
    const before = await listCases(agentId);
    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(start.body.run_id);
    const after = await listCases(agentId);

    expect(before.cases[0].last_result).toBe('never_run');
    expect(after.cases[0].last_result).toBe('passed');
  });

  it('rejects a run with only draft cases using 422 and stores no run (AC-33)', async () => {
    const agentId = await makeAgent();
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { dismissed: true });
    await api('POST', `/findings/${findingId}/eval-case`, { name: 'draft' });

    const res = await api('POST', `/agents/${agentId}/eval-runs`);
    const runs = await db().select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agentId));

    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('No confirmed eval cases');
    expect(runs).toHaveLength(0);
  });

  it('rejects a second run while one is running with 409 and keeps one run (AC-35)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId);
    llm.hold();

    const first = await api('POST', `/agents/${agentId}/eval-runs`);
    const second = await api('POST', `/agents/${agentId}/eval-runs`);
    const runs = await db().select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agentId));
    llm.release();
    await waitForEvalRun(first.body.run_id);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(runs).toHaveLength(1);
  });

  it('reports progress while a run is in flight', async () => {
    const agentId = await makeAgent();
    await addCase(agentId, 'c1');
    await addCase(agentId, 'c2');
    llm.hold();

    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    const running = await api('GET', `/eval-runs/${start.body.run_id}`);
    llm.release();
    await waitForEvalRun(start.body.run_id);

    expect(running.body.status).toBe('running');
    expect(running.body.progress).toEqual({ done: 0, total: 2 });
  });

  it('records the failing case as error, scores the others and ends partial (AC-40)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId, 'c1');
    await addCase(agentId, 'c2');
    await addCase(agentId, 'c3');
    llm.failOnCall = 2;

    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    const run = await waitForEvalRun(start.body.run_id);

    expect(run.status).toBe('partial');
    expect(run.results.map((r: any) => r.status)).toEqual(['passed', 'error', 'passed']);
    expect(run.results[1].error).toContain('provider exploded');
    expect(run.metrics.cases_scored).toBe(2);
  });

  it('answers 4xx naming Settings -> API Keys without a key and stores no run (AC-42)', async () => {
    const agentId = await makeAgent('anthropic');
    await addCase(agentId);

    const res = await api('POST', `/agents/${agentId}/eval-runs`);
    const runs = await db().select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agentId));

    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('Settings → API Keys');
    expect(runs).toHaveLength(0);
  });

  it('fails a run left running when the app boots (AC-43)', async () => {
    const agentId = await makeAgent();
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId,
        status: 'running',
        datasetVersion: 0,
        promptVersion: 1,
        provider: 'openai',
        model: 'm',
        configSnapshot: { provider: 'openai', model: 'm', system_prompt: 'p', prompt_version: 1, strategy: 'single-pass', skills: [] },
        casesSnapshot: [],
      })
      .returning();

    const booted = await buildApp({
      config: config(),
      db: db(),
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({ diff: DIFF_A }), llm: { openai: llm } },
    });
    await booted.close();
    const [after] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, row!.id));

    expect(after!.status).toBe('failed');
    expect(after!.finishedAt).not.toBeNull();
  });

  it('deletes cases and runs with the agent (AC-45)', async () => {
    const agentId = await makeAgent();
    const caseId = await addCase(agentId);
    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(start.body.run_id);

    await api('DELETE', `/agents/${agentId}`);
    const c = await api('GET', `/eval-cases/${caseId}`);
    const r = await api('GET', `/eval-runs/${start.body.run_id}`);

    expect(c.status).toBe(404);
    expect(r.status).toBe(404);
  });

  it('lists runs newest first with a trend of done runs, and a dashboard with the latest run per agent', async () => {
    const agentId = await makeAgent();
    await addCase(agentId);
    const a = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(a.body.run_id);
    const b = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(b.body.run_id);

    const runs = await api('GET', `/agents/${agentId}/eval-runs`);
    const dash = await api('GET', '/eval/dashboard');

    expect(runs.body.runs.map((r: any) => r.id)).toEqual([b.body.run_id, a.body.run_id]);
    expect(runs.body.trend.map((p: any) => p.run_id)).toEqual([a.body.run_id, b.body.run_id]);
    const card = dash.body.agents.find((x: any) => x.agent_id === agentId);
    expect(card.last_run.id).toBe(b.body.run_id);
    expect(dash.body.recent_runs.length).toBeLessThanOrEqual(20);
  });

  it('never writes agent_runs, reviews or findings for an eval run (REC3)', async () => {
    const agentId = await makeAgent();
    await addCase(agentId);

    const start = await api('POST', `/agents/${agentId}/eval-runs`);
    await waitForEvalRun(start.body.run_id);
    const agentRuns = await db().select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agentId));
    const reviews = await db().select().from(t.reviews).where(and(eq(t.reviews.agentId, agentId)));

    expect(agentRuns).toHaveLength(0);
    expect(reviews).toHaveLength(0);
  });

  // ---- NFR-3 ------------------------------------------------------------------------------

  it('answers 422, never 500, to malformed bodies on every write route (NFR-3)', async () => {
    const agentId = await makeAgent();
    const id = await addCase(agentId);
    const pr = await makePr();
    const findingId = await makeFinding(pr.id, agentId, { accepted: true });

    const results = await Promise.all([
      api('POST', `/agents/${agentId}/eval-cases`, { name: '' }),
      api('POST', `/agents/${agentId}/eval-cases`, { ...manualCase('x'), expectations: [] }),
      api('POST', `/agents/${agentId}/eval-cases`, { ...manualCase('x'), expectations: [{ kind: 'maybe' }] }),
      api('POST', `/findings/${findingId}/eval-case`, {}),
      api('POST', `/findings/${findingId}/eval-case`, { name: 7 }),
      api('PUT', `/eval-cases/${id}`, { name: 'x' }),
      api('PUT', `/eval-cases/${id}`, { name: 'x', expectations: 'nope' }),
      api('PUT', '/eval-cases/not-a-uuid', { name: 'x', expectations: [] }),
      api('DELETE', '/eval-cases/not-a-uuid'),
      api('POST', '/eval-cases/not-a-uuid/confirm'),
      api('POST', '/agents/not-a-uuid/eval-runs'),
    ]);

    expect(results.map((r) => r.status)).toEqual(Array(11).fill(422));
  });
});
