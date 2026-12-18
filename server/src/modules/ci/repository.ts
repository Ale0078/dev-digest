import { and, asc, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import type {
  AgentCiOverview,
  CiInstallation,
  CiRunListItem,
  CiRunListPage,
  CiTrigger,
} from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { agentPaths } from './bundle.js';
import type {
  CiRepo,
  CiRunStatusValue,
  CiRunUpsert,
  CiStore,
  ExportedSkill,
  InstallationUpsert,
  StoredInstallation,
  SyncError,
} from './types.js';

type InstallationRow = typeof t.ciInstallations.$inferSelect;

function installationToDto(row: InstallationRow): CiInstallation {
  return {
    id: row.id,
    agent_id: row.agentId,
    repo: row.repo,
    slug: row.slug,
    target_type: row.targetType,
    installed_at: row.installedAt.toISOString(),
    pr_url: row.prUrl,
    ci_fail_on: row.ciFailOn as CiInstallation['ci_fail_on'],
    triggers: row.triggers as CiTrigger[],
    post_as: row.postAs as CiInstallation['post_as'],
    last_synced_at: row.lastSyncedAt?.toISOString() ?? null,
    last_error: (row.lastError as SyncError | null) ?? null,
  };
}

function toStored(row: InstallationRow, agentModel: string): StoredInstallation {
  return {
    id: row.id,
    agentId: row.agentId,
    agentModel,
    repoId: row.repoId,
    repo: row.repo,
    ciFailOn: row.ciFailOn as StoredInstallation['ciFailOn'],
    slug: row.slug,
    prUrl: row.prUrl,
    exportedSkills: row.exportedSkills as ExportedSkill[],
    lastSyncedAt: row.lastSyncedAt,
  };
}

type RunJoinRow = {
  run: typeof t.agentRuns.$inferSelect;
  agentName: string | null;
};

function runToDto(r: RunJoinRow): CiRunListItem {
  const run = r.run;
  return {
    id: run.id,
    ran_at: run.ranAt.toISOString(),
    repo: run.repo ?? '',
    pr_number: run.prNumber,
    pr_url: run.prNumber != null && run.repo ? `https://github.com/${run.repo}/pull/${run.prNumber}` : null,
    agent_id: run.agentId,
    agent_name: r.agentName,
    verdict: (run.verdict as CiRunListItem['verdict']) ?? null,
    findings_count: run.findingsCount,
    cost_usd: run.costUsd,
    duration_ms: run.durationMs,
    status: run.status as CiRunListItem['status'],
    error: run.error,
    actions_url: run.actionsUrl ?? '',
    github_run_id: run.githubRunId ?? 0,
    run_attempt: run.githubRunAttempt ?? 1,
  };
}

const runKey = (id: number, attempt: number) => `${id}:${attempt}`;

/** Drizzle implementation of `CiStore`. The only file of the CI module that touches the database. */
export class CiRepository implements CiStore {
  constructor(private readonly db: Db) {}

  async findRepo(workspaceId: string, fullName: string): Promise<CiRepo | null> {
    const [row] = await this.db
      .select({ id: t.repos.id, fullName: t.repos.fullName })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)))
      .limit(1);
    return row ?? null;
  }

  async findInstallation(agentId: string, repoId: string): Promise<StoredInstallation | null> {
    const [row] = await this.db
      .select({ inst: t.ciInstallations, model: t.agents.model })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
      .where(and(eq(t.ciInstallations.agentId, agentId), eq(t.ciInstallations.repoId, repoId)))
      .limit(1);
    return row ? toStored(row.inst, row.model) : null;
  }

  async repoSlugs(repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ slug: t.ciInstallations.slug })
      .from(t.ciInstallations)
      .where(eq(t.ciInstallations.repoId, repoId));
    return rows.map((r) => r.slug);
  }

  async upsertInstallation(input: InstallationUpsert): Promise<CiInstallation> {
    const values = {
      agentId: input.agentId,
      repoId: input.repoId,
      repo: input.repo,
      targetType: 'gha' as const,
      installedAt: input.installedAt,
      prUrl: input.prUrl,
      ciFailOn: input.ciFailOn,
      triggers: input.triggers,
      postAs: input.postAs,
      slug: input.slug,
      manifestPath: agentPaths(input.slug).manifest,
      exportedSkills: input.exportedSkills,
    };
    // The conflict target is the unique index (agent_id, repo_id); slug is fixed at the first export.
    const rows = await this.db
      .insert(t.ciInstallations)
      .values(values)
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repoId],
        set: {
          repo: values.repo,
          installedAt: values.installedAt,
          prUrl: values.prUrl,
          ciFailOn: values.ciFailOn,
          triggers: values.triggers,
          postAs: values.postAs,
          manifestPath: values.manifestPath,
          exportedSkills: values.exportedSkills,
        },
      })
      .returning();
    return installationToDto(rows[0]!);
  }

  async listInstallations(workspaceId: string): Promise<StoredInstallation[]> {
    const rows = await this.db
      .select({ inst: t.ciInstallations, model: t.agents.model })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.ciInstallations.installedAt), asc(t.ciInstallations.id));
    return rows.map((r) => toStored(r.inst, r.model));
  }

  async runStatuses(installationId: string, runIds: number[]): Promise<Map<string, CiRunStatusValue>> {
    const out = new Map<string, CiRunStatusValue>();
    if (runIds.length === 0) return out;
    const rows = await this.db
      .select({
        id: t.agentRuns.githubRunId,
        attempt: t.agentRuns.githubRunAttempt,
        status: t.agentRuns.status,
      })
      .from(t.agentRuns)
      .where(
        and(
          eq(t.agentRuns.source, 'ci'),
          eq(t.agentRuns.ciInstallationId, installationId),
          inArray(t.agentRuns.githubRunId, runIds),
        ),
      );
    for (const r of rows) {
      if (r.id != null && r.attempt != null) out.set(runKey(r.id, r.attempt), r.status as CiRunStatusValue);
    }
    return out;
  }

  async saveRun(run: CiRunUpsert): Promise<void> {
    await this.db.transaction(async (tx) => {
      const fields = {
        agentId: run.agentId,
        ranAt: run.ranAt,
        provider: 'openrouter',
        model: run.model,
        durationMs: run.durationMs,
        costUsd: run.costUsd,
        status: run.status,
        error: run.error,
        findingsCount: run.findingsCount,
        blockers: run.blockers,
        repo: run.repo,
        prNumber: run.prNumber,
        actionsUrl: run.actionsUrl,
        verdict: run.verdict,
      };
      // A stored `done`/`failed` row never changes: the update only applies to a `running` one.
      const rows = await tx
        .insert(t.agentRuns)
        .values({
          ...fields,
          workspaceId: run.workspaceId,
          source: 'ci',
          githubRunId: run.githubRunId,
          githubRunAttempt: run.runAttempt,
          ciInstallationId: run.installationId,
        })
        .onConflictDoUpdate({
          target: [t.agentRuns.githubRunId, t.agentRuns.githubRunAttempt],
          targetWhere: sql`${t.agentRuns.source} = 'ci'`,
          set: fields,
          setWhere: eq(t.agentRuns.status, 'running'),
        })
        .returning({ id: t.agentRuns.id });
      const stored = rows[0];
      // `run_skills` rows exist only for `done` runs, and only for skills that still exist.
      if (stored && run.status === 'done' && run.skills.length > 0) {
        const existing = await tx
          .select({ id: t.skills.id })
          .from(t.skills)
          .where(inArray(t.skills.id, run.skills.map((s) => s.skill_id)));
        const alive = new Set(existing.map((s) => s.id));
        const links = run.skills
          .filter((s) => alive.has(s.skill_id))
          .map((s) => ({ runId: stored.id, skillId: s.skill_id, skillVersion: s.version }));
        if (links.length > 0) await tx.insert(t.runSkills).values(links).onConflictDoNothing();
      }
    });
  }

  async markSynced(installationId: string, at: Date): Promise<void> {
    await this.db
      .update(t.ciInstallations)
      .set({ lastSyncedAt: at, lastError: null })
      .where(eq(t.ciInstallations.id, installationId));
  }

  async markError(installationId: string, error: SyncError): Promise<void> {
    await this.db
      .update(t.ciInstallations)
      .set({ lastError: error })
      .where(eq(t.ciInstallations.id, installationId));
  }

  async agentOverview(
    workspaceId: string,
    agentId: string,
    page: number,
    pageSize: number,
  ): Promise<AgentCiOverview> {
    const installs = await this.db
      .select()
      .from(t.ciInstallations)
      .where(eq(t.ciInstallations.agentId, agentId))
      .orderBy(asc(t.ciInstallations.installedAt), asc(t.ciInstallations.id));

    const withLatest = await Promise.all(
      installs.map(async (row) => {
        const [latest] = await this.runSelect()
          .where(and(eq(t.agentRuns.source, 'ci'), eq(t.agentRuns.ciInstallationId, row.id)))
          .orderBy(desc(t.agentRuns.ranAt), desc(t.agentRuns.id))
          .limit(1);
        return { ...installationToDto(row), latest_run: latest ? runToDto(latest) : null };
      }),
    );

    const taken = await this.db
      .select({ repo: t.ciInstallations.repo, agentName: t.agents.name })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
      .where(and(eq(t.agents.workspaceId, workspaceId), ne(t.ciInstallations.agentId, agentId)))
      .orderBy(asc(t.ciInstallations.repo));

    const lastSynced = installs
      .map((i) => i.lastSyncedAt)
      .filter((d): d is Date => d != null)
      .sort((a, b) => b.getTime() - a.getTime())[0];

    const runs = await this.runsPage(
      and(eq(t.agentRuns.source, 'ci'), eq(t.agentRuns.agentId, agentId)),
      page,
      pageSize,
      lastSynced ?? null,
    );
    return {
      installations: withLatest,
      taken_repos: taken.map((r) => ({ repo: r.repo, agent_name: r.agentName })),
      runs,
    };
  }

  async listRuns(workspaceId: string, page: number, pageSize: number): Promise<CiRunListPage> {
    const [agg] = await this.db
      .select({ last: max(t.ciInstallations.lastSyncedAt) })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
      .where(eq(t.agents.workspaceId, workspaceId));
    return this.runsPage(
      and(eq(t.agentRuns.source, 'ci'), eq(t.agentRuns.workspaceId, workspaceId)),
      page,
      pageSize,
      agg?.last ?? null,
    );
  }

  private runSelect() {
    return this.db
      .select({ run: t.agentRuns, agentName: t.agents.name })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId));
  }

  private async runsPage(
    where: ReturnType<typeof and>,
    page: number,
    pageSize: number,
    lastSynced: Date | null,
  ): Promise<CiRunListPage> {
    const rows = await this.runSelect()
      .where(where)
      .orderBy(desc(t.agentRuns.ranAt), desc(t.agentRuns.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return {
      items: rows.slice(0, pageSize).map(runToDto),
      page,
      page_size: pageSize,
      has_next: rows.length > pageSize,
      last_synced_at: lastSynced?.toISOString() ?? null,
    };
  }
}
