import type {
  AgentCiOverview,
  CiRefreshResult,
  CiRunListPage,
  GitHubClient,
  RepoRef,
  WorkflowRunMeta,
} from '@devdigest/shared';
import { AppError, ConfigError, GitHubTokenMissingError, NotFoundError } from '../../platform/errors.js';
import { parseResultArtifact } from './artifact.js';
import { agentPaths } from './bundle.js';
import {
  AGENT_RUNS_PAGE_SIZE,
  ARTIFACT_MAX_BYTES,
  ARTIFACT_NAME,
  CI_RUNS_PAGE_SIZE,
  MSG,
  RUN_ERROR,
  SYNC_SAFETY_MARGIN_MS,
  WORKFLOW_RUNS_PER_PAGE,
} from './constants.js';
import type { CiAgentsPort, CiRunUpsert, CiStore, StoredInstallation, SyncError } from './types.js';
import { ciBlockers, ciVerdict } from './verdict.js';

export interface CiSyncDeps {
  store: CiStore;
  agents: CiAgentsPort;
  github: () => Promise<GitHubClient>;
  now: () => Date;
}

function repoRef(fullName: string): RepoRef {
  const i = fullName.indexOf('/');
  return { owner: fullName.slice(0, i), name: fullName.slice(i + 1) };
}

/** A safe `{code, message}` for storage: only our own `AppError`s are shown, never a raw error. */
function toSyncError(err: unknown): SyncError {
  if (err instanceof AppError) return { code: err.code, message: err.message };
  return { code: 'github_error', message: MSG.syncFailed };
}

/**
 * Read side of CI: run lists and the Refresh that pulls workflow results from the
 * GitHub Actions API into `agent_runs` rows (source 'ci'). Nothing is pushed in (NFR-2).
 */
export class CiSyncService {
  constructor(private readonly deps: CiSyncDeps) {}

  async overview(workspaceId: string, agentId: string, page: number): Promise<AgentCiOverview> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return this.deps.store.agentOverview(workspaceId, agentId, page, AGENT_RUNS_PAGE_SIZE);
  }

  listRuns(workspaceId: string, page: number): Promise<CiRunListPage> {
    return this.deps.store.listRuns(workspaceId, page, CI_RUNS_PAGE_SIZE);
  }

  /** Pull new and still-running workflow runs of every installation. One failing repository does not stop the others (AC-57). */
  async refresh(workspaceId: string): Promise<CiRefreshResult> {
    let github: GitHubClient;
    try {
      github = await this.deps.github();
    } catch (err) {
      if (err instanceof ConfigError) throw new GitHubTokenMissingError();
      throw err;
    }
    const installations = await this.deps.store.listInstallations(workspaceId);
    const result: CiRefreshResult['installations'] = [];
    for (const inst of installations) {
      const at = this.deps.now();
      let lastSynced = inst.lastSyncedAt;
      let lastError: SyncError | null = null;
      try {
        await this.syncInstallation(github, workspaceId, inst);
        await this.deps.store.markSynced(inst.id, at);
        lastSynced = at;
      } catch (err) {
        lastError = toSyncError(err);
        await this.deps.store.markError(inst.id, lastError);
      }
      result.push({
        id: inst.id,
        repo: inst.repo,
        last_synced_at: lastSynced?.toISOString() ?? null,
        last_error: lastError,
      });
    }
    return { installations: result };
  }

  private async syncInstallation(
    github: GitHubClient,
    workspaceId: string,
    inst: StoredInstallation,
  ): Promise<void> {
    const ref = repoRef(inst.repo);
    const listed = await github.listWorkflowRuns(ref, agentPaths(inst.slug).workflowFile, { perPage: WORKFLOW_RUNS_PER_PAGE });
    const stored = await this.deps.store.runStatuses(inst.id, listed.map((r) => r.id));
    const since = inst.lastSyncedAt ? inst.lastSyncedAt.getTime() - SYNC_SAFETY_MARGIN_MS : null;

    const seen = new Set<string>();
    for (const run of listed) {
      const key = `${run.id}:${run.run_attempt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const state = stored.get(key);
      // A finished run is final (AC-68).
      if (state === 'done' || state === 'failed') continue;
      const fresh = since === null || Date.parse(run.updated_at) >= since;
      if (!fresh && state !== 'running') continue;
      await this.deps.store.saveRun(await this.toRun(github, ref, workspaceId, inst, run));
    }
  }

  private async toRun(
    github: GitHubClient,
    ref: RepoRef,
    workspaceId: string,
    inst: StoredInstallation,
    run: WorkflowRunMeta,
  ): Promise<CiRunUpsert> {
    const base: CiRunUpsert = {
      workspaceId,
      installationId: inst.id,
      agentId: inst.agentId,
      model: inst.agentModel,
      repo: inst.repo,
      prNumber: run.pr_number,
      githubRunId: run.id,
      runAttempt: run.run_attempt,
      actionsUrl: run.html_url,
      ranAt: new Date(run.run_started_at ?? run.created_at),
      status: 'running',
      error: null,
      findingsCount: null,
      costUsd: null,
      durationMs: null,
      verdict: null,
      blockers: null,
      skills: [],
    };
    if (run.status !== 'completed') return base;

    const failed = (error: string): CiRunUpsert => ({ ...base, status: 'failed', error });

    const artifacts = await github.listRunArtifacts(ref, run.id);
    const meta = artifacts.find((a) => a.name === ARTIFACT_NAME && !a.expired);
    if (!meta) return failed(RUN_ERROR.unavailable);
    if (meta.size_in_bytes > ARTIFACT_MAX_BYTES) return failed(RUN_ERROR.invalid);
    const bytes = await github.downloadArtifact(ref, meta.id);
    if (bytes === null) return failed(RUN_ERROR.unavailable);

    const parsed = parseResultArtifact(bytes);
    if (!parsed.ok) return failed(RUN_ERROR.invalid);
    const a = parsed.artifact;
    return {
      ...base,
      status: 'done',
      findingsCount: a.findings_count,
      costUsd: a.cost_usd,
      durationMs: a.duration_ms,
      verdict: ciVerdict(a, inst.ciFailOn),
      blockers: ciBlockers(a, inst.ciFailOn),
      skills: inst.exportedSkills,
    };
  }
}
