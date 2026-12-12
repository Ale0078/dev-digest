import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type {
  EvalCase,
  EvalCaseList,
  EvalCaseResult,
  EvalDashboard,
  EvalExpectation,
  EvalMetrics,
  EvalRun,
  EvalRunRecord,
  EvalRunResult,
} from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { ConflictError, ValidationError } from '../../platform/errors.js';
import { MSG } from './constants.js';
import type {
  CaseSnapshot,
  EvalStore,
  FindingSource,
  NewCase,
  StoredConfigSnapshot,
} from './types.js';

type CaseRow = typeof t.evalCases.$inferSelect;
type RunRow = typeof t.evalRuns.$inferSelect;
type ResultRow = typeof t.evalRunResults.$inferSelect;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Postgres error fields, whether thrown directly or wrapped (`cause`) by drizzle. */
function pgError(err: unknown): { code?: string; constraint?: string } {
  const e = err as { code?: string; constraint_name?: string; cause?: unknown } | null;
  if (e?.code) return { code: e.code, constraint: e.constraint_name };
  return e?.cause ? pgError(e.cause) : {};
}

function caseToDto(row: CaseRow): EvalCase {
  return {
    id: row.id,
    agent_id: row.agentId,
    owner_kind: row.ownerKind,
    owner_id: row.ownerId,
    name: row.name,
    input_diff: row.inputDiff ?? '',
    pr_title: row.inputMeta?.pr_title ?? '',
    pr_body: row.inputMeta?.pr_body ?? '',
    expectations: row.expectedOutput ?? [],
    notes: row.notes ?? null,
    status: row.status,
    source_finding_id: row.sourceFindingId,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function runToDto(row: RunRow, agentName: string): EvalRun {
  const config = row.configSnapshot as StoredConfigSnapshot;
  return {
    id: row.id,
    agent_id: row.agentId,
    agent_name: agentName,
    status: row.status,
    started_at: row.ranAt.toISOString(),
    finished_at: row.finishedAt?.toISOString() ?? null,
    dataset_version: row.datasetVersion,
    prompt_version: row.promptVersion,
    provider: row.provider as EvalRun['provider'],
    model: row.model,
    // Skill bodies stay in the DB; the API shows id, name and version only.
    config: {
      provider: config.provider,
      model: config.model,
      system_prompt: config.system_prompt,
      prompt_version: config.prompt_version,
      strategy: config.strategy,
      skills: config.skills.map((s) => ({ id: s.id, name: s.name, version: s.version })),
    },
    cost_usd: row.costUsd,
    progress: { done: row.casesDone, total: row.casesTotal },
    metrics: {
      recall: row.recall,
      precision: row.precision,
      grounding_pass_rate: row.citationAccuracy,
      invalid_citations: row.invalidCitations ?? 0,
      unlabeled_findings: row.unlabeledFindings ?? 0,
      cases_passed: row.casesPassed ?? 0,
      cases_scored: row.casesScored ?? 0,
      cases_total: row.casesTotal,
    },
    error: row.error,
  };
}

function resultToDto(row: ResultRow): EvalRunResult {
  return {
    case_id: row.caseId,
    case_name: row.caseName,
    status: row.status,
    expectations: row.expectations as EvalRunResult['expectations'],
    findings: row.findings as EvalRunResult['findings'],
    invalid_citations: row.invalidCitations as EvalRunResult['invalid_citations'],
    unlabeled_findings: row.unlabeledFindings,
    returned_findings: row.returnedFindings,
    cost_usd: row.costUsd,
    error: row.error,
  };
}

/** Eval data access. The only file of the module that touches the DB. */
export class EvalRepository implements EvalStore {
  constructor(private db: Db) {}

  // ---- cases -----------------------------------------------------------------

  async listCases(workspaceId: string, agentId: string): Promise<EvalCaseList> {
    const [agent] = await this.db
      .select({ v: t.agents.evalDatasetVersion })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId)))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));

    // last_result: the case's result in the agent's latest done run.
    const [latest] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.agentId, agentId),
          eq(t.evalRuns.status, 'done'),
        ),
      )
      .orderBy(desc(t.evalRuns.ranAt))
      .limit(1);
    const results = latest
      ? await this.db
          .select({ caseId: t.evalRunResults.caseId, status: t.evalRunResults.status })
          .from(t.evalRunResults)
          .where(eq(t.evalRunResults.runId, latest.id))
      : [];
    const byCase = new Map(results.map((r) => [r.caseId, r.status]));
    return {
      dataset_version: agent?.v ?? 0,
      cases: rows.map((row) => ({
        ...caseToDto(row),
        last_result: (byCase.get(row.id) ?? 'never_run') as EvalCaseResult,
      })),
    };
  }

  async getCase(workspaceId: string, caseId: string): Promise<EvalCase | null> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)));
    return row ? caseToDto(row) : null;
  }

  async insertCase(workspaceId: string, input: NewCase, at: Date): Promise<EvalCase> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.evalCases)
          .values({
            workspaceId,
            agentId: input.agentId,
            ownerKind: 'agent',
            ownerId: input.agentId,
            name: input.name,
            inputDiff: input.inputDiff,
            inputMeta: { pr_title: input.prTitle, pr_body: input.prBody },
            expectedOutput: input.expectations,
            notes: input.notes,
            status: input.status,
            sourceFindingId: input.sourceFindingId,
            createdAt: at,
            updatedAt: at,
          })
          .returning();
        await this.bumpDatasetVersion(tx, workspaceId, input.agentId);
        return caseToDto(row!);
      });
    } catch (err) {
      if (pgError(err).code === '23505' && input.sourceFindingId) {
        const existing = await this.caseIdForFinding(workspaceId, input.sourceFindingId);
        throw new ConflictError(MSG.caseExists, { existing_case_id: existing });
      }
      throw err;
    }
  }

  async updateCase(
    workspaceId: string,
    caseId: string,
    input: { name: string; expectations: EvalExpectation[]; notes: string | null },
    at: Date,
  ): Promise<EvalCase | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(t.evalCases)
        .set({ name: input.name, expectedOutput: input.expectations, notes: input.notes, updatedAt: at })
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)))
        .returning();
      if (!row) return null;
      await this.bumpDatasetVersion(tx, workspaceId, row.agentId);
      return caseToDto(row);
    });
  }

  async confirmCase(workspaceId: string, caseId: string, at: Date): Promise<EvalCase | null> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(t.evalCases)
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)));
      if (!current) return null;
      if (current.status === 'confirmed') return caseToDto(current);
      const [row] = await tx
        .update(t.evalCases)
        .set({ status: 'confirmed', updatedAt: at })
        .where(eq(t.evalCases.id, caseId))
        .returning();
      await this.bumpDatasetVersion(tx, workspaceId, current.agentId);
      return caseToDto(row!);
    });
  }

  async deleteCase(workspaceId: string, caseId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(t.evalCases)
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, caseId)))
        .returning({ agentId: t.evalCases.agentId });
      if (!row) return false;
      await this.bumpDatasetVersion(tx, workspaceId, row.agentId);
      return true;
    });
  }

  async findingSource(workspaceId: string, findingId: string): Promise<FindingSource | null> {
    const [row] = await this.db
      .select({ finding: t.findings, review: t.reviews, pull: t.pullRequests })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .innerJoin(t.pullRequests, eq(t.reviews.prId, t.pullRequests.id))
      .where(and(eq(t.findings.id, findingId), eq(t.pullRequests.workspaceId, workspaceId)));
    if (!row) return null;
    const files = await this.db
      .select({ path: t.prFiles.path, patch: t.prFiles.patch })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, row.pull.id))
      .orderBy(asc(t.prFiles.path));
    const f = row.finding;
    return {
      finding: {
        id: f.id,
        file: f.file,
        start_line: f.startLine,
        end_line: f.endLine,
        severity: f.severity as FindingSource['finding']['severity'],
        category: f.category as FindingSource['finding']['category'],
        title: f.title,
        acceptedAt: f.acceptedAt,
        dismissedAt: f.dismissedAt,
      },
      agentId: row.review.agentId,
      pull: { title: row.pull.title, body: row.pull.body },
      files,
    };
  }

  async caseIdForFinding(workspaceId: string, findingId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: t.evalCases.id })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.sourceFindingId, findingId)));
    return row?.id ?? null;
  }

  // ---- runs ------------------------------------------------------------------

  async countConfirmed(workspaceId: string, agentId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.agentId, agentId),
          eq(t.evalCases.status, 'confirmed'),
        ),
      );
    return row?.n ?? 0;
  }

  async hasRunning(workspaceId: string, agentId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.agentId, agentId),
          eq(t.evalRuns.status, 'running'),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async createRun(
    workspaceId: string,
    agentId: string,
    config: StoredConfigSnapshot,
    at: Date,
  ): Promise<{ runId: string; snapshot: CaseSnapshot[] }> {
    try {
      return await this.db.transaction(async (tx) => {
        const cases = await tx
          .select()
          .from(t.evalCases)
          .where(
            and(
              eq(t.evalCases.workspaceId, workspaceId),
              eq(t.evalCases.agentId, agentId),
              eq(t.evalCases.status, 'confirmed'),
            ),
          )
          .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
        if (cases.length === 0) throw new ValidationError(MSG.noConfirmedCases);
        const [agent] = await tx
          .select({ v: t.agents.evalDatasetVersion })
          .from(t.agents)
          .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
        const snapshot: CaseSnapshot[] = cases.map((c) => ({
          case_id: c.id,
          name: c.name,
          input_diff: c.inputDiff ?? '',
          pr_title: c.inputMeta?.pr_title ?? '',
          pr_body: c.inputMeta?.pr_body ?? '',
          expectations: c.expectedOutput ?? [],
        }));
        const [run] = await tx
          .insert(t.evalRuns)
          .values({
            workspaceId,
            agentId,
            status: 'running',
            ranAt: at,
            datasetVersion: agent?.v ?? 0,
            promptVersion: config.prompt_version,
            provider: config.provider,
            model: config.model,
            configSnapshot: config,
            casesSnapshot: snapshot,
            casesTotal: snapshot.length,
          })
          .returning({ id: t.evalRuns.id });
        return { runId: run!.id, snapshot };
      });
    } catch (err) {
      // The partial unique index allows one running run per agent (AC-35).
      if (pgError(err).code === '23505') throw new ConflictError(MSG.runInProgress);
      throw err;
    }
  }

  async recordResult(runId: string, position: number, r: EvalRunResult): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.insert(t.evalRunResults).values({
        runId,
        // The case may be deleted while the run is in flight (AC-32): a vanished id is stored as null.
        caseId:
          r.case_id === null
            ? null
            : sql<string | null>`(select ${t.evalCases.id} from ${t.evalCases} where ${t.evalCases.id} = ${r.case_id})`,
        caseName: r.case_name,
        position,
        status: r.status,
        expectations: r.expectations,
        findings: r.findings,
        invalidCitations: r.invalid_citations,
        unlabeledFindings: r.unlabeled_findings,
        returnedFindings: r.returned_findings,
        costUsd: r.cost_usd,
        error: r.error,
      });
      await tx
        .update(t.evalRuns)
        .set({ casesDone: sql`${t.evalRuns.casesDone} + 1` })
        .where(eq(t.evalRuns.id, runId));
    });
  }

  async finishRun(
    runId: string,
    outcome: {
      status: 'done' | 'partial' | 'failed';
      metrics: EvalMetrics | null;
      costUsd: number | null;
      error: string | null;
    },
    at: Date,
  ): Promise<void> {
    const m = outcome.metrics;
    await this.db
      .update(t.evalRuns)
      .set({
        status: outcome.status,
        finishedAt: at,
        recall: m?.recall ?? null,
        precision: m?.precision ?? null,
        citationAccuracy: m?.grounding_pass_rate ?? null,
        invalidCitations: m?.invalid_citations ?? null,
        unlabeledFindings: m?.unlabeled_findings ?? null,
        casesPassed: m?.cases_passed ?? null,
        casesScored: m?.cases_scored ?? null,
        costUsd: outcome.costUsd,
        error: outcome.error,
      })
      .where(eq(t.evalRuns.id, runId));
  }

  async reapRunning(at: Date): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', finishedAt: at, error: 'The server restarted while the run was in progress' })
      .where(eq(t.evalRuns.status, 'running'))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }

  async listRuns(workspaceId: string, agentId: string): Promise<EvalRun[]> {
    const rows = await this.db
      .select({ run: t.evalRuns, agentName: t.agents.name })
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId)))
      .orderBy(desc(t.evalRuns.ranAt), desc(t.evalRuns.id));
    return rows.map((r) => runToDto(r.run, r.agentName));
  }

  async getRun(workspaceId: string, runId: string): Promise<EvalRunRecord | null> {
    const [row] = await this.db
      .select({ run: t.evalRuns, agentName: t.agents.name })
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, runId)));
    if (!row) return null;
    const results = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, runId))
      .orderBy(asc(t.evalRunResults.position));
    return { ...runToDto(row.run, row.agentName), results: results.map(resultToDto) };
  }

  async dashboard(workspaceId: string, recentLimit: number): Promise<EvalDashboard> {
    const latest = await this.db
      .selectDistinctOn([t.evalRuns.agentId], { run: t.evalRuns, agentName: t.agents.name })
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(eq(t.evalRuns.workspaceId, workspaceId))
      .orderBy(t.evalRuns.agentId, desc(t.evalRuns.ranAt));
    const recent = await this.db
      .select({ run: t.evalRuns, agentName: t.agents.name })
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(eq(t.evalRuns.workspaceId, workspaceId))
      .orderBy(desc(t.evalRuns.ranAt), desc(t.evalRuns.id))
      .limit(recentLimit);
    return {
      agents: latest
        .map((r) => ({
          agent_id: r.run.agentId,
          agent_name: r.agentName,
          model: r.run.model,
          last_run: runToDto(r.run, r.agentName),
        }))
        .sort((a, b) => b.last_run.started_at.localeCompare(a.last_run.started_at)),
      recent_runs: recent.map((r) => runToDto(r.run, r.agentName)),
    };
  }

  // ---- internal ---------------------------------------------------------------

  /** AC-23 / REC4: every real case change raises the agent's dataset version by 1. */
  private async bumpDatasetVersion(tx: Tx, workspaceId: string, agentId: string): Promise<void> {
    await tx
      .update(t.agents)
      .set({ evalDatasetVersion: sql`${t.agents.evalDatasetVersion} + 1` })
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
  }
}
