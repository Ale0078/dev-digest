import type {
  AgentCiOverview,
  CiFailOn,
  CiInstallation,
  CiPostAs,
  CiRunListItem,
  CiRunListPage,
  CiTrigger,
  Provider,
} from '@devdigest/shared';

/**
 * Ports of the CI module. The services depend on these interfaces only;
 * `repository.ts` implements `CiStore`.
 */

/** The agent fields the export needs. */
export interface CiAgent {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  systemPrompt: string;
  strategy: 'auto' | 'single-pass' | 'map-reduce';
  ciFailOn: CiFailOn;
}

export interface CiSkill {
  id: string;
  name: string;
  description: string;
  body: string;
  version: number;
}

/** What the services use from the agents module. */
export interface CiAgentsPort {
  getById(workspaceId: string, id: string): Promise<CiAgent | undefined>;
  effectiveSkills(agentId: string): Promise<CiSkill[]>;
}

export interface CiRepo {
  id: string;
  fullName: string;
}

export interface ExportedSkill {
  skill_id: string;
  version: number;
}

/** An installation as the services need it (includes the server-only columns). */
export interface StoredInstallation {
  id: string;
  agentId: string;
  agentModel: string;
  repoId: string;
  repo: string;
  ciFailOn: CiFailOn;
  slug: string;
  prUrl: string | null;
  exportedSkills: ExportedSkill[];
  lastSyncedAt: Date | null;
}

export interface InstallationUpsert {
  agentId: string;
  repoId: string;
  repo: string;
  prUrl: string | null;
  ciFailOn: CiFailOn;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  /** Fixed at the first export; stored with the per-agent manifest path. */
  slug: string;
  exportedSkills: ExportedSkill[];
  installedAt: Date;
}

export type CiRunStatusValue = 'running' | 'done' | 'failed';

/** One workflow-run attempt to store as an `agent_runs` row (source 'ci'). */
export interface CiRunUpsert {
  workspaceId: string;
  installationId: string;
  agentId: string;
  model: string;
  repo: string;
  prNumber: number | null;
  githubRunId: number;
  runAttempt: number;
  actionsUrl: string;
  ranAt: Date;
  status: CiRunStatusValue;
  error: string | null;
  findingsCount: number | null;
  costUsd: number | null;
  durationMs: number | null;
  verdict: 'request_changes' | 'comment' | null;
  blockers: number | null;
  /** Skills to record in `run_skills` (only used for a `done` run). */
  skills: ExportedSkill[];
}

export interface SyncError {
  code: string;
  message: string;
}

export interface CiStore {
  findRepo(workspaceId: string, fullName: string): Promise<CiRepo | null>;
  findInstallation(agentId: string, repoId: string): Promise<StoredInstallation | null>;
  /** Slugs of every agent installed in `repoId`. */
  repoSlugs(repoId: string): Promise<string[]>;
  /** Insert or update the installation of `(agentId, repoId)`; the slug is never changed on update. */
  upsertInstallation(input: InstallationUpsert): Promise<CiInstallation>;
  listInstallations(workspaceId: string): Promise<StoredInstallation[]>;
  /** Stored status per `${runId}:${attempt}` for the given workflow run ids. */
  runStatuses(installationId: string, runIds: number[]): Promise<Map<string, CiRunStatusValue>>;
  /** Insert a run, or advance a stored `running` one; a stored `done`/`failed` row never changes. */
  saveRun(run: CiRunUpsert): Promise<void>;
  markSynced(installationId: string, at: Date): Promise<void>;
  markError(installationId: string, error: SyncError): Promise<void>;
  agentOverview(
    workspaceId: string,
    agentId: string,
    page: number,
    pageSize: number,
  ): Promise<AgentCiOverview>;
  listRuns(workspaceId: string, page: number, pageSize: number): Promise<CiRunListPage>;
}

export type { CiRunListItem };
