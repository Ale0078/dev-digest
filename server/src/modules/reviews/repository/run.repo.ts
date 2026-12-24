import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { MultiRunDetail, MultiRunSummary, RunSummary, RunTrace } from '@devdigest/shared';

// ---- in-flight / history --------------------------------------------------

/** In-flight runs for a PR (status='running') — the server-side source of
 *  truth for "which agents are running now". Joined with the agent name. */
export async function activeRunsForPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<{ run_id: string; agent_id: string | null; agent_name: string | null; ran_at: string | null }[]> {
  const rows = await db
    .select({
      id: t.agentRuns.id,
      agentId: t.agentRuns.agentId,
      ranAt: t.agentRuns.ranAt,
      agentName: t.agents.name,
    })
    .from(t.agentRuns)
    .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
    .where(
      and(
        eq(t.agentRuns.workspaceId, workspaceId),
        eq(t.agentRuns.prId, prId),
        eq(t.agentRuns.status, 'running'),
      ),
    );
  return rows.map((r) => ({
    run_id: r.id,
    agent_id: r.agentId,
    agent_name: r.agentName ?? null,
    ran_at: r.ranAt ? r.ranAt.toISOString() : null,
  }));
}

/** All runs for a PR (any status), newest first — the PR run history. */
export async function listRunsForPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<RunSummary[]> {
  const rows = await db
    .select({ run: t.agentRuns, agentName: t.agents.name })
    .from(t.agentRuns)
    .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
    .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.prId, prId)))
    .orderBy(desc(t.agentRuns.ranAt));
  return rows.map(({ run, agentName }) => ({
    run_id: run.id,
    agent_id: run.agentId,
    agent_name: agentName ?? null,
    provider: run.provider,
    model: run.model,
    status: run.status,
    error: run.error,
    duration_ms: run.durationMs,
    tokens_in: run.tokensIn,
    tokens_out: run.tokensOut,
    cost_usd: run.costUsd,
    findings_count: run.findingsCount,
    grounding: run.grounding,
    ran_at: run.ranAt ? run.ranAt.toISOString() : null,
    score: run.score,
    blockers: run.blockers,
    multi_agent_run_id: run.multiAgentRunId,
  }));
}

/**
 * Delete one agent run (+ its trace via FK cascade) AND the review it produced.
 * Workspace-scoped. `reviews.run_id` has no FK to `agent_runs`, so the review
 * (and its findings, which DO cascade from `reviews`) must be removed explicitly
 * here — otherwise deleting a run from the timeline leaves its findings orphaned
 * in the Review Runs list below.
 */
export async function deleteAgentRun(
  db: Db,
  workspaceId: string,
  runId: string,
): Promise<boolean> {
  await db
    .delete(t.reviews)
    .where(and(eq(t.reviews.runId, runId), eq(t.reviews.workspaceId, workspaceId)));
  const rows = await db
    .delete(t.agentRuns)
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.workspaceId, workspaceId)))
    .returning({ id: t.agentRuns.id });
  return rows.length > 0;
}

/** Mark a still-running run as cancelled (no-op if it already finished). */
export async function cancelRunIfRunning(db: Db, runId: string): Promise<boolean> {
  const rows = await db
    .update(t.agentRuns)
    .set({ status: 'cancelled' })
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.status, 'running')))
    .returning({ id: t.agentRuns.id });
  return rows.length > 0;
}

/** On boot: any run still 'running' is orphaned (its process died / restarted),
 *  so mark it failed. Prevents permanently stuck "running" runs in the UI. */
export async function reapStaleRunningRuns(db: Db): Promise<number> {
  const rows = await db
    .update(t.agentRuns)
    .set({ status: 'failed' })
    // Only local runs die with the process; a `running` CI run is a GitHub run the next Refresh settles.
    .where(and(eq(t.agentRuns.status, 'running'), eq(t.agentRuns.source, 'local')))
    .returning({ id: t.agentRuns.id });
  return rows.length;
}

// ---- observability: agent_runs + run_traces -------------------------------

/** Create an agent_runs row in `running` state; returns its id (= the runId). */
export async function createAgentRun(
  db: Db,
  values: {
    workspaceId: string;
    agentId: string | null;
    prId: string;
    provider: string | null;
    model: string | null;
    /** SPEC-04: group id when the run is one lane of a multi-agent run. */
    multiAgentRunId?: string | null;
  },
): Promise<string> {
  const [row] = await db
    .insert(t.agentRuns)
    .values({
      workspaceId: values.workspaceId,
      agentId: values.agentId,
      prId: values.prId,
      provider: values.provider,
      model: values.model,
      status: 'running',
      source: 'local',
      multiAgentRunId: values.multiAgentRunId ?? null,
    })
    .returning({ id: t.agentRuns.id });
  return row!.id;
}

/** SPEC-04: create the group row of a multi-agent run; returns its id. */
export async function createMultiAgentRun(
  db: Db,
  values: { workspaceId: string; prId: string },
): Promise<string> {
  const [row] = await db
    .insert(t.multiAgentRuns)
    .values({ workspaceId: values.workspaceId, prId: values.prId })
    .returning({ id: t.multiAgentRuns.id });
  return row!.id;
}

/** SPEC-04: one multi-agent run with its lane run ids (workspace-scoped). */
export async function getMultiAgentRun(
  db: Db,
  workspaceId: string,
  id: string,
): Promise<MultiRunDetail | undefined> {
  const [group] = await db
    .select()
    .from(t.multiAgentRuns)
    .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
  if (!group) return undefined;
  const [pr] = await db
    .select({ repoId: t.pullRequests.repoId })
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.id, group.prId), eq(t.pullRequests.workspaceId, workspaceId)));
  if (!pr) return undefined;
  const lanes = await db
    .select({ id: t.agentRuns.id })
    .from(t.agentRuns)
    .where(and(eq(t.agentRuns.multiAgentRunId, id), eq(t.agentRuns.workspaceId, workspaceId)))
    .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
  return {
    id: group.id,
    pr_id: group.prId,
    repo_id: pr.repoId,
    created_at: group.ranAt.toISOString(),
    run_ids: lanes.map((l) => l.id),
  };
}

/** SPEC-04 AC-51: the repo's most recent multi-agent runs with lane counts, newest first. */
export async function listMultiAgentRuns(
  db: Db,
  workspaceId: string,
  repoId: string,
  limit = 20,
): Promise<MultiRunSummary[]> {
  const g = t.multiAgentRuns;
  const rows = await db
    .select({
      id: g.id,
      prId: g.prId,
      ranAt: g.ranAt,
      prNumber: t.pullRequests.number,
      prTitle: t.pullRequests.title,
      agentCount: sql<number>`count(${t.agentRuns.id})::int`,
      runningCount: sql<number>`count(*) filter (where ${t.agentRuns.status} = 'running')::int`,
      failedCount: sql<number>`count(*) filter (where ${t.agentRuns.status} in ('failed', 'cancelled'))::int`,
    })
    .from(g)
    .innerJoin(t.pullRequests, eq(t.pullRequests.id, g.prId))
    .leftJoin(t.agentRuns, eq(t.agentRuns.multiAgentRunId, g.id))
    .where(
      and(
        eq(g.workspaceId, workspaceId),
        eq(t.pullRequests.workspaceId, workspaceId),
        eq(t.pullRequests.repoId, repoId),
      ),
    )
    .groupBy(g.id, g.prId, g.ranAt, t.pullRequests.number, t.pullRequests.title)
    .orderBy(desc(g.ranAt), desc(g.id))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    pr_id: r.prId,
    repo_id: repoId,
    pr_number: r.prNumber,
    pr_title: r.prTitle,
    created_at: r.ranAt.toISOString(),
    agent_count: r.agentCount,
    running_count: r.runningCount,
    failed_count: r.failedCount,
  }));
}

export async function completeAgentRun(
  db: Db,
  runId: string,
  values: {
    status: 'done' | 'failed' | 'cancelled';
    durationMs: number;
    tokensIn: number;
    tokensOut: number;
    /** USD from the LLM usage; null when unknown or the run failed. */
    costUsd?: number | null;
    findingsCount: number;
    grounding: string;
    /** Review score (0-100); null on failed/cancelled runs. */
    score?: number | null;
    /** Findings that tripped the agent's gate; 0 on failed/cancelled runs. */
    blockers?: number | null;
    /** Failure reason (status='failed') / cancellation note. Null clears it. */
    error?: string | null;
  },
): Promise<void> {
  await db
    .update(t.agentRuns)
    .set({
      status: values.status,
      durationMs: values.durationMs,
      tokensIn: values.tokensIn,
      tokensOut: values.tokensOut,
      costUsd: values.costUsd ?? null,
      findingsCount: values.findingsCount,
      grounding: values.grounding,
      score: values.score ?? null,
      blockers: values.blockers ?? null,
      error: values.error ?? null,
    })
    .where(eq(t.agentRuns.id, runId));
}

/** Persist the WHOLE run log as ONE document. PK = runId → agent_runs. */
export async function saveRunTrace(db: Db, runId: string, trace: RunTrace): Promise<void> {
  await db
    .insert(t.runTraces)
    .values({ runId, trace })
    .onConflictDoUpdate({ target: t.runTraces.runId, set: { trace } });
}

/** M2 — one row per skill injected into a run, with the version injected. */
export async function insertRunSkills(
  db: Db,
  runId: string,
  skills: { skillId: string; version: number }[],
): Promise<void> {
  if (skills.length === 0) return;
  await db
    .insert(t.runSkills)
    .values(skills.map((s) => ({ runId, skillId: s.skillId, skillVersion: s.version })))
    .onConflictDoNothing();
}

export async function getRunTrace(db: Db, runId: string): Promise<RunTrace | undefined> {
  const [row] = await db.select().from(t.runTraces).where(eq(t.runTraces.runId, runId));
  if (!row) return undefined;
  const trace = row.trace as RunTrace;
  // The jsonb is never migrated: traces written before M1 lack stats.cost_usd,
  // before M2 config.skills / prompt_assembly.skills_tokens, before M3 config.intent /
  // prompt_assembly.intent(_tokens) — normalise to null.
  return {
    ...trace,
    config: { ...trace.config, skills: trace.config.skills ?? null, intent: trace.config.intent ?? null },
    stats: { ...trace.stats, cost_usd: trace.stats.cost_usd ?? null },
    prompt_assembly: {
      ...trace.prompt_assembly,
      skills_tokens: trace.prompt_assembly.skills_tokens ?? null,
      intent: trace.prompt_assembly.intent ?? null,
      intent_tokens: trace.prompt_assembly.intent_tokens ?? null,
      specs_tokens: trace.prompt_assembly.specs_tokens ?? null,
    },
    // Before M5 (project context) these keys are absent — normalise to null.
    specs_tokens: trace.specs_tokens ?? null,
    specs_skipped: trace.specs_skipped ?? null,
  };
}
