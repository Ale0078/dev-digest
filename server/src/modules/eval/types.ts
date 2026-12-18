import type {
  EvalCase,
  EvalCaseList,
  EvalConfigSnapshot,
  EvalDashboard,
  EvalExpectation,
  EvalMetrics,
  EvalRun,
  EvalRunRecord,
  EvalRunResult,
  EvalRunStatus,
  LLMProvider,
  Provider,
  Severity,
  FindingCategory,
  UnifiedDiff,
} from '@devdigest/shared';

/**
 * Ports of the eval module. The service and the executor depend on these
 * interfaces only; `repository.ts` implements `EvalStore`.
 */

/** A case frozen into a run when it starts (the snapshot). */
export interface CaseSnapshot {
  case_id: string;
  name: string;
  input_diff: string;
  pr_title: string;
  pr_body: string;
  expectations: EvalExpectation[];
}

/** The configuration snapshot as stored: the public one plus what is needed to re-run (skill text). */
export type StoredConfigSnapshot = Omit<EvalConfigSnapshot, 'skills'> & {
  skills: (EvalConfigSnapshot['skills'][number] & { description: string; body: string })[];
};

export interface NewCase {
  agentId: string;
  name: string;
  inputDiff: string;
  prTitle: string;
  prBody: string;
  expectations: EvalExpectation[];
  notes: string | null;
  status: 'draft' | 'confirmed';
  sourceFindingId: string | null;
}

/** What the service needs to turn a finding into a case. */
export interface FindingSource {
  finding: {
    id: string;
    file: string;
    start_line: number;
    end_line: number;
    severity: Severity;
    category: FindingCategory;
    title: string;
    acceptedAt: Date | null;
    dismissedAt: Date | null;
  };
  /** `reviews.agent_id` (no FK): null for an agent-less review. */
  agentId: string | null;
  pull: { title: string; body: string | null };
  files: { path: string; patch: string | null }[];
}

export interface EvalStore {
  // ---- cases (every method is workspace-scoped; a miss is null / false) ----
  listCases(workspaceId: string, agentId: string): Promise<EvalCaseList>;
  getCase(workspaceId: string, caseId: string): Promise<EvalCase | null>;
  /** Throws ConflictError (with `existing_case_id`) when the finding already has a case. */
  insertCase(workspaceId: string, input: NewCase, at: Date): Promise<EvalCase>;
  updateCase(
    workspaceId: string,
    caseId: string,
    input: { name: string; expectations: EvalExpectation[]; notes: string | null },
    at: Date,
  ): Promise<EvalCase | null>;
  /** Confirming an already confirmed case returns it unchanged (no dataset-version bump). */
  confirmCase(workspaceId: string, caseId: string, at: Date): Promise<EvalCase | null>;
  deleteCase(workspaceId: string, caseId: string): Promise<boolean>;
  findingSource(workspaceId: string, findingId: string): Promise<FindingSource | null>;
  caseIdForFinding(workspaceId: string, findingId: string): Promise<string | null>;

  // ---- runs ----
  countConfirmed(workspaceId: string, agentId: string): Promise<number>;
  hasRunning(workspaceId: string, agentId: string): Promise<boolean>;
  /** One tx: snapshot the confirmed cases + the dataset version and insert a `running` run. */
  createRun(
    workspaceId: string,
    agentId: string,
    config: StoredConfigSnapshot,
    at: Date,
  ): Promise<{ runId: string; snapshot: CaseSnapshot[] }>;
  recordResult(runId: string, position: number, result: EvalRunResult): Promise<void>;
  finishRun(
    runId: string,
    outcome: { status: Exclude<EvalRunStatus, 'running'>; metrics: EvalMetrics | null; costUsd: number | null; error: string | null },
    at: Date,
  ): Promise<void>;
  /** Boot reaper: every `running` run becomes `failed`. Returns how many. */
  reapRunning(at: Date): Promise<number>;
  listRuns(workspaceId: string, agentId: string): Promise<EvalRun[]>;
  getRun(workspaceId: string, runId: string): Promise<EvalRunRecord | null>;
  dashboard(workspaceId: string, recentLimit: number): Promise<EvalDashboard>;
}

/** The agent facts a run needs (a subset of the agents repository). */
export interface EvalAgent {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  systemPrompt: string;
  strategy: string;
  version: number;
}

export interface EvalAgents {
  getById(workspaceId: string, agentId: string): Promise<EvalAgent | undefined>;
  effectiveSkills(
    agentId: string,
  ): Promise<{ id: string; name: string; description: string; body: string; version: number }[]>;
}

export interface EvalDeps {
  store: EvalStore;
  agents: EvalAgents;
  /** Wired from `adapters/git/diff-parser.ts` in the Container. */
  parseDiff: (text: string) => UnifiedDiff;
  /** Resolves a provider; throws ConfigError when no key is configured. */
  llm: (provider: Provider) => Promise<LLMProvider>;
  now: () => Date;
}
