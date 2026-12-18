import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';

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

const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

/**
 * Test-local provider: wraps MockLLMProvider, counts `completeStructured`
 * calls, optionally holds every call at a gate, and fails for model `m-fail`.
 */
class HoldingLLM implements LLMProvider {
  readonly id = 'openai' as const;
  inner = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
  pending = 0;
  structuredCalls = 0;
  private open: () => void = () => undefined;
  private gate: Promise<void>;

  constructor(gated: boolean) {
    this.gate = gated ? new Promise<void>((r) => (this.open = r)) : Promise.resolve();
  }
  release() {
    this.open();
  }
  listModels(): Promise<ModelInfo[]> {
    return this.inner.listModels();
  }
  complete(req: CompletionRequest): Promise<CompletionResult> {
    return this.inner.complete(req);
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.structuredCalls++;
    this.pending++;
    await this.gate;
    if (req.model === 'm-fail') throw new Error('provider exploded');
    return this.inner.completeStructured(req);
  }
  embed(texts: string[]): Promise<number[][]> {
    return this.inner.embed(texts);
  }
}

let repoSeq = 0;
async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `multi-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting.',
    })
    .returning();
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

async function waitFor(cond: () => boolean, timeoutMs = 5000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

d('SPEC-04 multi-agent review (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(llm: LLMProvider) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });
  }

  async function insertAgent(model: string, enabled = true, ws = workspaceId) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({
        workspaceId: ws,
        name: `Agent ${model}`,
        provider: 'openai',
        model,
        systemPrompt: 'review',
        enabled,
      })
      .returning();
    return a!;
  }

  async function runCount() {
    return (await pg.handle.db.select().from(t.agentRuns)).length;
  }

  it('AC-14/15 NFR-1: returns multi_run_id + run ids at once; every lane starts before the first finishes', async () => {
    const llm = new HoldingLLM(true);
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const [A, B, C] = [await insertAgent('m-a'), await insertAgent('m-b'), await insertAgent('m-c')];

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentIds: [A.id, B.id, C.id] },
    });
    // Expected: the response arrives while the LLM gate is still closed
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.multi_run_id).toEqual(expect.any(String));
    expect(body.runs).toHaveLength(3);

    // Expected: all 3 lanes reach the provider before any is released (parallel start)
    await waitFor(() => llm.pending === 3);
    llm.release();
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    // Expected: every lane row carries the same group id and finished
    expect(runs).toHaveLength(3);
    expect(new Set(runs.map((r) => r.multiAgentRunId))).toEqual(new Set([body.multi_run_id]));
    expect(runs.every((r) => r.status === 'done')).toBe(true);
    await app.close();
  });

  it('AC-16: one failing lane does not affect the others', async () => {
    const app = await appWith(new HoldingLLM(false));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const B = await insertAgent('m-fail');
    const C = await insertAgent('m-c');

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentIds: [A.id, B.id, C.id] },
    });
    expect(res.statusCode).toBe(200);
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    const statusOf = (agentId: string) => runs.find((r) => r.agentId === agentId)?.status;

    // Expected: A and C are done, B failed
    expect(statusOf(A.id)).toBe('done');
    expect(statusOf(C.id)).toBe('done');
    expect(statusOf(B.id)).toBe('failed');

    // Expected: the good lanes persisted their findings
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    const agentIdsWithFindings = reviews
      .filter((r: { findings: unknown[] }) => r.findings.length > 0)
      .map((r: { agent_id: string }) => r.agent_id);
    expect(new Set(agentIdsWithFindings)).toEqual(new Set([A.id, C.id]));
    await app.close();
  });

  it('AC-17: 400 → 404 → 422, and no run is created', async () => {
    const app = await appWith(new HoldingLLM(false));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const off = await insertAgent('m-off', false);

    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'Other' }).returning();
    const foreignAgent = await insertAgent('m-foreign', true, other!.id);
    const foreign = await setupRepoAndPr(pg.handle.db, other!.id);

    const before = await runCount();
    const groupsBefore = (await pg.handle.db.select().from(t.multiAgentRuns)).length;
    const post = (prId: string, agentIds: string[]) =>
      app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: { agentIds } });

    // Expected: empty and duplicate lists are 400
    expect((await post(pr.id, [])).statusCode).toBe(400);
    expect((await post(pr.id, [A.id, A.id])).statusCode).toBe(400);
    // Expected: a foreign agent or a foreign PR is 404
    expect((await post(pr.id, [A.id, foreignAgent.id])).statusCode).toBe(404);
    expect((await post(foreign.pr.id, [A.id])).statusCode).toBe(404);
    // Expected: a disabled agent is 422
    expect((await post(pr.id, [A.id, off.id])).statusCode).toBe(422);

    // Expected: no agent_runs row and no multi_agent_runs row was created
    expect(await runCount()).toBe(before);
    expect(await pg.handle.db.select().from(t.multiAgentRuns)).toHaveLength(groupsBefore);
    await app.close();
  });

  it('AC-40: lanes are ordinary runs and reviews (agent id, name, run id)', async () => {
    const app = await appWith(new HoldingLLM(false));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const B = await insertAgent('m-b');

    const body = (
      await app.inject({
        method: 'POST',
        url: `/pulls/${pr.id}/review`,
        payload: { agentIds: [A.id, B.id] },
      })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const runs = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    for (const agent of [A, B]) {
      const runId = body.runs.find((r: { agent_id: string }) => r.agent_id === agent.id).run_id;
      // Expected: the run list has the lane with agent id and name
      const run = runs.find((r: { run_id: string }) => r.run_id === runId);
      // Expected: ...and carries the group id, so the PR page can link its last multi-run without another request
      expect(run).toMatchObject({ agent_id: agent.id, agent_name: agent.name, multi_agent_run_id: body.multi_run_id });
      // Expected: the review list has the lane's review tied to the same run id
      const review = reviews.find((r: { run_id: string }) => r.run_id === runId);
      expect(review).toMatchObject({ agent_id: agent.id, agent_name: agent.name });
    }
    await app.close();
  });

  it('AC-41/42 NFR-6: GET returns the lane ids; foreign and unknown ids are 404', async () => {
    const app = await appWith(new HoldingLLM(false));
    const { pr, repo } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const B = await insertAgent('m-b');
    const body = (
      await app.inject({
        method: 'POST',
        url: `/pulls/${pr.id}/review`,
        payload: { agentIds: [A.id, B.id] },
      })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const got = await app.inject({ method: 'GET', url: `/multi-agent-runs/${body.multi_run_id}` });
    // Expected: the detail lists this PR and exactly the lane run ids
    expect(got.statusCode).toBe(200);
    expect(got.json()).toMatchObject({ id: body.multi_run_id, pr_id: pr.id, repo_id: repo.id });
    expect(new Set(got.json().run_ids)).toEqual(new Set(body.runs.map((r: { run_id: string }) => r.run_id)));

    // Expected: a multi-run of another workspace is 404
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'Other 2' }).returning();
    const foreign = await setupRepoAndPr(pg.handle.db, other!.id);
    const [foreignMulti] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId: other!.id, prId: foreign.pr.id })
      .returning();
    expect(
      (await app.inject({ method: 'GET', url: `/multi-agent-runs/${foreignMulti!.id}` })).statusCode,
    ).toBe(404);
    // Expected: a random uuid is 404
    expect(
      (await app.inject({ method: 'GET', url: `/multi-agent-runs/${crypto.randomUUID()}` })).statusCode,
    ).toBe(404);
    await app.close();
  });

  it('AC-51/52/56: lists the repo multi-runs newest first with lane counts; a foreign repo is []', async () => {
    const app = await appWith(new HoldingLLM(false));
    const { pr, repo } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const B = await insertAgent('m-fail');
    const first = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentIds: [A.id] } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const second = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentIds: [A.id, B.id] } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    const res = await app.inject({ method: 'GET', url: `/multi-agent-runs?repoId=${repo.id}` });
    // Expected: newest multi-run first, with agent and failed counts and the PR number/title
    expect(res.statusCode).toBe(200);
    const list = res.json();
    expect(list.map((r: { id: string }) => r.id)).toEqual([second.multi_run_id, first.multi_run_id]);
    expect(list[0]).toMatchObject({
      pr_id: pr.id,
      repo_id: repo.id,
      pr_number: pr.number,
      pr_title: pr.title,
      agent_count: 2,
      running_count: 0,
      failed_count: 1,
    });
    expect(list[1]).toMatchObject({ agent_count: 1, running_count: 0, failed_count: 0 });

    // Expected: another workspace's repo id lists nothing
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'Other 3' }).returning();
    const foreign = await setupRepoAndPr(pg.handle.db, other!.id);
    const empty = await app.inject({ method: 'GET', url: `/multi-agent-runs?repoId=${foreign.repo.id}` });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual([]);
    // Expected: a missing or non-uuid repoId is a 422
    expect((await app.inject({ method: 'GET', url: '/multi-agent-runs?repoId=x' })).statusCode).toBe(422);
    await app.close();
  });

  it('AC-10/11 NFR-2: estimates average the last 10 done runs; null costs are skipped', async () => {
    const app = await appWith(new HoldingLLM(false));
    const agent = await insertAgent('m-est');
    const noData = await insertAgent('m-nodata');
    const base = Date.UTC(2026, 0, 1);
    const day = 86_400_000;
    const rows: (typeof t.agentRuns.$inferInsert)[] = [];
    // 12 done runs, oldest first: i=0,1 fall outside the newest 10 (huge values prove it)
    for (let i = 0; i < 12; i++) {
      rows.push({
        workspaceId,
        agentId: agent.id,
        status: 'done',
        ranAt: new Date(base + i * day),
        durationMs: i < 2 ? 900_000 : i * 1000,
        // i=2,3 have unknown cost; i=4..11 cost i/100
        costUsd: i < 2 ? 50 : i < 4 ? null : i / 100,
      });
    }
    // 2 failed runs newer than all done ones must be ignored
    for (let i = 0; i < 2; i++) {
      rows.push({
        workspaceId,
        agentId: agent.id,
        status: 'failed',
        ranAt: new Date(base + (20 + i) * day),
        durationMs: 777_000,
        costUsd: 9,
      });
    }
    await pg.handle.db.insert(t.agentRuns).values(rows);

    const res = await app.inject({ method: 'GET', url: '/agents/run-estimates' });
    expect(res.statusCode).toBe(200);
    const list = res.json() as { agent_id: string; duration_ms: number | null; cost_usd: number | null }[];
    const est = list.find((e) => e.agent_id === agent.id)!;
    // Expected: duration mean of i=2..11 (x1000) = 6500; cost mean of i=4..11 = 0.075
    expect(est.duration_ms).toBeCloseTo(6500, 3);
    expect(est.cost_usd).toBeCloseTo(0.075, 6);
    // Expected: an agent with no done runs has null/null
    expect(list.find((e) => e.agent_id === noData.id)).toEqual({
      agent_id: noData.id,
      duration_ms: null,
      cost_usd: null,
    });
    await app.close();
  });

  it('NFR-4: estimate and read requests make no LLM calls', async () => {
    const llm = new HoldingLLM(false);
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentIds: [A.id] } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const calls = llm.structuredCalls;
    const all = llm.inner.calls.length;

    await app.inject({ method: 'GET', url: '/agents/run-estimates' });
    await app.inject({ method: 'GET', url: `/multi-agent-runs/${body.multi_run_id}` });
    await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` });
    await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` });

    // Expected: the provider saw no further call of any kind
    expect(llm.structuredCalls).toBe(calls);
    expect(llm.inner.calls.length).toBe(all);
    await app.close();
  });

  it('NFR-5: a 3-agent multi-run makes 3x the LLM calls of one single run', async () => {
    const llm = new HoldingLLM(false);
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const A = await insertAgent('m-a');
    const B = await insertAgent('m-b');
    const C = await insertAgent('m-c');

    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: A.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const single = llm.structuredCalls;
    expect(single).toBeGreaterThan(0);

    await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentIds: [A.id, B.id, C.id] },
    });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 4 });

    // Expected: 1 single run + 3 lanes = 4x the single-run call count
    expect(llm.structuredCalls).toBe(single * 4);
    // sanity: the group has 3 lanes
    const groups = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, pr.id));
    expect(groups).toHaveLength(1);
    await app.close();
  });
});
