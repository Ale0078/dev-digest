import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { zipSync, strToU8 } from 'fflate';
import type { FastifyInstance } from 'fastify';
import type { AgentCiOverview, CiRefreshResult, CiRunListPage } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import { GitHubActionsForbiddenError } from '../src/platform/errors.js';
import { reapStaleRunningRuns } from '../src/modules/reviews/repository/run.repo.js';
import * as t from '../src/db/schema.js';
import { FakeGitHubCi, result } from './helpers/fake-github-ci.js';

/**
 * SPEC-04 Refresh: CI results are pulled from the (fake) Actions API into `agent_runs`
 * rows with source 'ci', over a real Postgres. No LLM is ever called (NFR-4).
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const REPO_A = 'acme/payments-api';
const REPO_B = 'acme/second';
/** An `updated_at` that is always newer than any `last_synced_at` the tests produce. */
const FUTURE = '2099-01-01T00:00:00Z';

d('SPEC-04 CI Refresh (Testcontainers pg, GitHub fake)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let gh: FakeGitHubCi;
  const llm = new MockLLMProvider('openai');
  let agentA: string;
  let agentB: string;
  let skillIds: string[];

  const db = () => pg.handle.db;
  const ciRuns = () =>
    db().select().from(t.agentRuns).where(eq(t.agentRuns.source, 'ci')).orderBy(t.agentRuns.githubRunId, t.agentRuns.githubRunAttempt);
  const refresh = () => app.inject({ method: 'POST', url: '/ci/refresh' });
  const refreshOk = async () => (await refresh()).json() as CiRefreshResult;

  async function install(agentId: string, repo: string) {
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/export-ci/zip`,
      payload: { repo },
    });
    expect(res.statusCode).toBe(200);
  }

  async function reset() {
    await db().delete(t.agentRuns).where(eq(t.agentRuns.source, 'ci'));
    await db().update(t.ciInstallations).set({ lastSyncedAt: null, lastError: null });
    gh.runs.clear();
    gh.workflowRuns.clear();
    gh.listedWorkflows = [];
    gh.artifacts.clear();
    gh.downloads.clear();
    gh.calls = [];
    gh.clearFailures();
  }

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    gh = new FakeGitHubCi();
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        github: gh,
        embedder: new MockEmbedder(),
        git: new MockGitClient(),
        secrets: new MockSecretsProvider({}),
        llm: { openai: llm, openrouter: llm },
        runnerBundle: { read: async () => '// runner' },
      },
    });

    const mk = async (name: string, skills: number) => {
      const [a] = await db()
        .insert(t.agents)
        .values({ workspaceId, name, provider: 'openrouter', model: 'm/x', systemPrompt: 'p', ciFailOn: 'warning' })
        .returning();
      const ids: string[] = [];
      for (let i = 0; i < skills; i += 1) {
        const [s] = await db()
          .insert(t.skills)
          .values({ workspaceId, name: `${name} s${i}`, description: 'd', type: 'custom', source: 'manual', body: 'b', version: 3 })
          .returning();
        await db().insert(t.agentSkills).values({ agentId: a!.id, skillId: s!.id, order: i });
        ids.push(s!.id);
      }
      return { id: a!.id, ids };
    };
    const a = await mk('Agent A', 2);
    agentA = a.id;
    skillIds = a.ids;
    agentB = (await mk('Agent B', 0)).id;
    await db().insert(t.repos).values({ workspaceId, owner: 'acme', name: 'second', fullName: REPO_B, defaultBranch: 'main' });
    await install(agentA, REPO_A);
    await install(agentB, REPO_B);
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  beforeEach(reset);

  it('AC-62/63: three new completed runs become three CI runs with the stored values, listed through the API', async () => {
    for (const id of [101, 102, 103]) {
      gh.addCompletedRun(REPO_A, { id, pr_number: 5, run_started_at: `2026-06-0${id - 100}T10:00:00Z`, updated_at: FUTURE }, result());
    }
    const out = await refreshOk();
    // Expected: both installations synced, no error.
    expect(out.installations.map((i) => i.last_error)).toEqual([null, null]);

    const rows = await ciRuns();
    // Expected: three source=ci rows, no PR link.
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.source === 'ci' && r.prId === null)).toBe(true);
    // Expected: artifact values and run facts are stored.
    expect(rows[0]).toMatchObject({
      status: 'done',
      findingsCount: 3,
      costUsd: 0.02,
      durationMs: 12_000,
      repo: REPO_A,
      prNumber: 5,
      githubRunId: 101,
      githubRunAttempt: 1,
      actionsUrl: `https://github.com/${REPO_A}/actions/runs/101`,
      agentId: agentA,
    });

    const list = (await app.inject({ method: 'GET', url: '/ci/runs' })).json() as CiRunListPage;
    // Expected: newest first, with the PR link built from repo + number.
    expect(list.items.map((i) => i.github_run_id)).toEqual([103, 102, 101]);
    expect(list.items[0]).toMatchObject({
      agent_name: 'Agent A',
      pr_url: `https://github.com/${REPO_A}/pull/5`,
      status: 'done',
      findings_count: 3,
    });
    expect(list.last_synced_at).not.toBeNull();

    const overview = (await app.inject({ method: 'GET', url: `/agents/${agentA}/ci` })).json() as AgentCiOverview;
    // Expected: the agent's installation with its latest run, the other agent's repo as taken.
    expect(overview.installations).toHaveLength(1);
    expect(overview.installations[0]!.latest_run?.github_run_id).toBe(103);
    expect(overview.taken_repos).toEqual([{ repo: REPO_B, agent_name: 'Agent B' }]);
    expect(overview.runs.items).toHaveLength(3);
  });

  it('AC-62: two agents in one repository each read their own workflow file', async () => {
    const [c] = await db()
      .insert(t.agents)
      .values({ workspaceId, name: 'Agent C', provider: 'openrouter', model: 'm/x', systemPrompt: 'p', ciFailOn: 'warning' })
      .returning();
    try {
      await install(c!.id, REPO_A);
      for (const id of [701, 702]) gh.addCompletedRun(REPO_A, { id, updated_at: FUTURE }, result(), 'devdigest-agent-a.yml');
      gh.addCompletedRun(REPO_A, { id: 703, updated_at: FUTURE }, result(), 'devdigest-agent-c.yml');
      const out = await refreshOk();
      // Expected: all three installations synced without error.
      expect(out.installations.map((i) => i.last_error)).toEqual([null, null, null]);
      // Expected: each agent's workflow file was listed.
      expect(gh.listedWorkflows).toEqual(expect.arrayContaining(['devdigest-agent-a.yml', 'devdigest-agent-c.yml']));
      const rows = await ciRuns();
      // Expected: two runs for agent A, one for agent C.
      expect(rows.filter((r) => r.agentId === agentA).map((r) => r.githubRunId)).toEqual([701, 702]);
      expect(rows.filter((r) => r.agentId === c!.id).map((r) => r.githubRunId)).toEqual([703]);
    } finally {
      await db().delete(t.agentRuns).where(eq(t.agentRuns.agentId, c!.id));
      await db().delete(t.ciInstallations).where(eq(t.ciInstallations.agentId, c!.id));
      await db().delete(t.agents).where(eq(t.agents.id, c!.id));
    }
  });

  it('AC-64: the verdict comes from the counts and the exported gate (warning gate)', async () => {
    gh.addCompletedRun(REPO_A, { id: 201, updated_at: FUTURE }, result({ critical: 0, warning: 1, suggestion: 0, findings_count: 1 }));
    gh.addCompletedRun(REPO_A, { id: 202, updated_at: FUTURE }, result({ critical: 0, warning: 0, suggestion: 2, findings_count: 2 }));
    await refresh();
    const rows = await ciRuns();
    // Expected: a warning trips a `warning` gate, two suggestions do not.
    expect(rows.map((r) => [r.githubRunId, r.verdict, r.blockers])).toEqual([
      [201, 'request_changes', 1],
      [202, 'comment', 0],
    ]);
  });

  it('AC-65: a run with no artifact, an expired one, or a gone download is failed with "result unavailable"', async () => {
    gh.addCompletedRun(REPO_A, { id: 301, updated_at: FUTURE }, null);
    gh.addCompletedRun(REPO_A, { id: 302, updated_at: FUTURE }, result());
    gh.artifacts.set(302, [{ id: 3020, name: 'devdigest-result', expired: true, size_in_bytes: 100 }]);
    gh.addCompletedRun(REPO_A, { id: 303, updated_at: FUTURE }, result());
    gh.downloads.set(3031, null);
    await refresh();
    const rows = await ciRuns();
    // Expected: failed, the reason stored, no numbers kept.
    expect(rows.map((r) => [r.status, r.error, r.findingsCount, r.costUsd])).toEqual([
      ['failed', 'result unavailable', null, null],
      ['failed', 'result unavailable', null, null],
      ['failed', 'result unavailable', null, null],
    ]);
  });

  it('AC-66: findings_count -1 is "invalid result" and keeps no artifact values', async () => {
    gh.addCompletedRun(REPO_A, { id: 401, updated_at: FUTURE }, result({ findings_count: -1 }));
    await refresh();
    const [row] = await ciRuns();
    // Expected: failed with the invalid reason and empty values.
    expect(row).toMatchObject({ status: 'failed', error: 'invalid result', findingsCount: null, costUsd: null, durationMs: null, verdict: null });
  });

  it('NFR-3: an oversize artifact (declared size over 1 MB) is "invalid result"', async () => {
    const big = zipSync({ 'devdigest-result.json': strToU8(JSON.stringify(result()) + ' '.repeat(1_100_000)) });
    gh.addCompletedRun(REPO_A, { id: 501, updated_at: FUTURE }, null);
    gh.artifacts.set(501, [{ id: 5011, name: 'devdigest-result', expired: false, size_in_bytes: 900 }]);
    gh.downloads.set(5011, big);
    await refresh();
    const [row] = await ciRuns();
    // Expected: rejected before inflating.
    expect(row).toMatchObject({ status: 'failed', error: 'invalid result' });
  });

  it('AC-67: a running run is stored as running, then updated to done by the next refresh', async () => {
    gh.addRun(REPO_A, { id: 601, status: 'in_progress', updated_at: '2026-06-01T10:05:00Z' });
    await refresh();
    expect((await ciRuns())[0]).toMatchObject({ status: 'running', findingsCount: null });
    // The run finishes; its updated_at is older than the sync time, so only the stored `running` state keeps it in.
    gh.addCompletedRun(REPO_A, { id: 601, updated_at: '2026-06-01T10:06:00Z' }, result());
    await refresh();
    const rows = await ciRuns();
    // Expected: still one row, now done with the values.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'done', findingsCount: 3 });
  });

  it('CR-2: a run updated a few minutes before last_synced_at (clock skew) and not stored is still ingested', async () => {
    await db().update(t.ciInstallations).set({ lastSyncedAt: new Date('2026-06-01T10:30:00Z') });
    gh.addCompletedRun(REPO_A, { id: 651, updated_at: '2026-06-01T10:25:00Z' }, result());
    await refresh();
    // Expected: the 5-minute-old run is inside the safety margin, so it is stored as done.
    expect(await ciRuns()).toHaveLength(1);
    expect((await ciRuns())[0]).toMatchObject({ githubRunId: 651, status: 'done' });
  });

  it('AC-68: a repeated refresh leaves done and failed rows unchanged', async () => {
    gh.addCompletedRun(REPO_A, { id: 701, updated_at: FUTURE }, result());
    gh.addCompletedRun(REPO_A, { id: 702, updated_at: FUTURE }, result({ findings_count: -5 }));
    await refresh();
    const before = await ciRuns();
    // The artifacts change on GitHub afterwards; stored final rows must not follow.
    gh.addCompletedRun(REPO_A, { id: 701, updated_at: FUTURE }, result({ findings_count: 9, critical: 9 }));
    gh.addCompletedRun(REPO_A, { id: 702, updated_at: FUTURE }, result());
    await refresh();
    // Expected: identical rows.
    expect(await ciRuns()).toEqual(before);
  });

  it('AC-69: attempts 1 and 2 of one run id are two CI runs', async () => {
    gh.addCompletedRun(REPO_A, { id: 801, run_attempt: 1, updated_at: FUTURE }, result());
    gh.addCompletedRun(REPO_A, { id: 801, run_attempt: 2, updated_at: FUTURE }, result({ findings_count: 1, critical: 0, warning: 0, suggestion: 1 }));
    await refresh();
    // Expected: two rows keyed by (run id, attempt).
    expect((await ciRuns()).map((r) => [r.githubRunId, r.githubRunAttempt])).toEqual([
      [801, 1],
      [801, 2],
    ]);
  });

  it('AC-70: CI runs do not touch the PR run history or the PR list', async () => {
    const [pr] = await db().select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    const [repo] = await db().select().from(t.repos).where(eq(t.repos.id, pr!.repoId));
    const list = () => app.inject({ method: 'GET', url: `/repos/${repo!.id}/pulls` });
    const localRuns = () => db().select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr!.id));
    const beforeList = (await list()).body;
    const beforeRuns = await localRuns();
    gh.addCompletedRun(REPO_A, { id: 901, pr_number: 482, updated_at: FUTURE }, result({ cost_usd: 5 }));
    await refresh();
    // Expected: the PR's runs and the PR list (incl. cost/findings) are byte-identical.
    expect(await localRuns()).toEqual(beforeRuns);
    expect((await list()).body).toBe(beforeList);
    // Expected: the CI row has no pr_id.
    expect((await ciRuns())[0]!.prId).toBeNull();
  });

  it('AC-71: a done run records the exported skills (still existing) in run_skills; a failed run records none', async () => {
    gh.addCompletedRun(REPO_A, { id: 1001, updated_at: FUTURE }, result());
    gh.addCompletedRun(REPO_A, { id: 1002, updated_at: FUTURE }, null);
    // One exported skill was deleted since the export.
    await db().delete(t.skills).where(eq(t.skills.id, skillIds[1]!));
    await refresh();
    const rows = await ciRuns();
    const done = rows.find((r) => r.githubRunId === 1001)!;
    const failed = rows.find((r) => r.githubRunId === 1002)!;
    const links = await db().select().from(t.runSkills).where(eq(t.runSkills.runId, done.id));
    // Expected: only the surviving skill, with the exported version.
    expect(links).toEqual([{ runId: done.id, skillId: skillIds[0], skillVersion: 3 }]);
    // Expected: nothing for the failed run.
    expect(await db().select().from(t.runSkills).where(eq(t.runSkills.runId, failed.id))).toEqual([]);
  });

  it('AC-57/74: one repository failing marks only its installation; the other is synced', async () => {
    gh.addCompletedRun(REPO_A, { id: 1101, updated_at: FUTURE }, result());
    gh.failOn('listWorkflowRuns', new GitHubActionsForbiddenError(), REPO_B);
    const out = await refreshOk();
    const a = out.installations.find((i) => i.repo === REPO_A)!;
    const b = out.installations.find((i) => i.repo === REPO_B)!;
    // Expected: A synced with no error, B errored with the stable code and no sync time.
    expect(a.last_error).toBeNull();
    expect(a.last_synced_at).not.toBeNull();
    expect(b.last_error).toEqual({ code: 'github_actions_forbidden', message: expect.any(String) });
    expect(b.last_synced_at).toBeNull();
    // Expected: the error is stored, and the run of A was ingested.
    const [row] = await db().select().from(t.ciInstallations).where(eq(t.ciInstallations.repo, REPO_B));
    expect(row!.lastError).toMatchObject({ code: 'github_actions_forbidden' });
    expect(await ciRuns()).toHaveLength(1);
    // Expected: the next good refresh clears the error.
    gh.clearFailures();
    const again = await refreshOk();
    expect(again.installations.every((i) => i.last_error === null)).toBe(true);
  });

  it('a non-AppError failure is stored with a generic message, not the raw error text', async () => {
    gh.failOn('listWorkflowRuns', new Error('raw secret ghp_LEAK'), REPO_A);
    const out = await refreshOk();
    const a = out.installations.find((i) => i.repo === REPO_A)!;
    // Expected: a safe code and message.
    expect(a.last_error?.code).toBe('github_error');
    expect(JSON.stringify(a.last_error)).not.toContain('ghp_LEAK');
  });

  it('Q2: a run already older than the last sync (and not stored as running) is not re-read', async () => {
    gh.addCompletedRun(REPO_A, { id: 1201, updated_at: FUTURE }, result());
    await refresh();
    await db().delete(t.agentRuns).where(eq(t.agentRuns.source, 'ci'));
    // Same run listed again with an old updated_at: skipped because the installation synced after it.
    gh.addCompletedRun(REPO_A, { id: 1201, updated_at: '2026-06-01T10:05:00Z' }, result());
    await refresh();
    // Expected: nothing re-ingested.
    expect(await ciRuns()).toHaveLength(0);
  });

  it('NFR-5: ten refreshes over five runs still leave five runs', async () => {
    for (const id of [1301, 1302, 1303, 1304, 1305]) {
      gh.addCompletedRun(REPO_A, { id, updated_at: FUTURE }, result());
    }
    for (let i = 0; i < 10; i += 1) await refresh();
    // Expected: no duplicates.
    expect(await ciRuns()).toHaveLength(5);
  });

  it('a missing GitHub token fails the whole refresh with github_token_missing', async () => {
    const bare = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient(),
        secrets: new MockSecretsProvider({}),
        llm: { openai: llm, openrouter: llm },
      },
    });
    try {
      const res = await bare.inject({ method: 'POST', url: '/ci/refresh' });
      // Expected: 400 with the stable code.
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('github_token_missing');
    } finally {
      await bare.close();
    }
  });

  it('list pages: run history of an agent is 20 per page, the workspace list 50, with has_next', async () => {
    for (let i = 0; i < 51; i += 1) {
      gh.addCompletedRun(REPO_A, { id: 2000 + i, created_at: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(), run_started_at: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(), updated_at: FUTURE }, result());
    }
    await refresh();
    const page1 = (await app.inject({ method: 'GET', url: '/ci/runs' })).json() as CiRunListPage;
    const page2 = (await app.inject({ method: 'GET', url: '/ci/runs?page=2' })).json() as CiRunListPage;
    // Expected: 50 on the first page with a next page, 1 on the second.
    expect([page1.items.length, page1.has_next]).toEqual([50, true]);
    expect([page2.items.length, page2.has_next]).toEqual([1, false]);
    const agentPage = (await app.inject({ method: 'GET', url: `/agents/${agentA}/ci` })).json() as AgentCiOverview;
    // Expected: 20 per page in the agent history.
    expect([agentPage.runs.items.length, agentPage.runs.has_next]).toEqual([20, true]);
  });

  it('Q1: the boot reaper fails stale local runs but leaves running CI runs alone', async () => {
    gh.addRun(REPO_A, { id: 1401, status: 'in_progress' });
    await refresh();
    const [pr] = await db().select().from(t.pullRequests).limit(1);
    const [local] = await db()
      .insert(t.agentRuns)
      .values({ workspaceId, agentId: agentA, prId: pr!.id, status: 'running', source: 'local' })
      .returning();
    await reapStaleRunningRuns(db());
    // Expected: the CI run is still running, the local one is failed.
    expect((await ciRuns())[0]!.status).toBe('running');
    const [after] = await db().select().from(t.agentRuns).where(and(eq(t.agentRuns.id, local!.id)));
    expect(after!.status).toBe('failed');
    await db().delete(t.agentRuns).where(eq(t.agentRuns.id, local!.id));
  });

  it('NFR-4 and NFR-2: no LLM call is made, and there is no route that accepts inbound CI data', async () => {
    gh.addCompletedRun(REPO_A, { id: 1501, updated_at: FUTURE }, result());
    await refresh();
    // Expected: the mock LLM was never touched.
    expect(llm.calls).toEqual([]);
    // Expected: no ingest route exists.
    const res = await app.inject({ method: 'POST', url: '/ci/runs', payload: { id: 1 } });
    expect(res.statusCode).toBe(404);
  });
});
