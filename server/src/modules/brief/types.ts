import type { BlastRadius, PrIntentRecord } from '@devdigest/shared';
import type { LLMProvider } from '@devdigest/shared';
import type { ProjectContextDoc } from '@devdigest/reviewer-core';

/**
 * Ports for the brief module. `BriefService` depends on these interfaces only;
 * `repository.ts` implements `BriefStore` with Drizzle and the `Container` getter wires the rest.
 */

/** The PR (and its repo) a brief is generated for, mapped at the repository boundary. */
export interface BriefPull {
  id: string;
  number: number;
  title: string;
  body: string | null;
  headSha: string;
  repo: { id: string; owner: string; name: string; clonePath: string | null };
}

export interface BriefFileRow {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

export interface BriefStore {
  /** The PR if it belongs to the workspace (tenancy guard). */
  getPull(workspaceId: string, prId: string): Promise<BriefPull | undefined>;
  listFiles(prId: string): Promise<BriefFileRow[]>;
  /** The raw stored JSON (unvalidated), or undefined. */
  get(prId: string): Promise<unknown | undefined>;
  put(prId: string, json: unknown): Promise<void>;
}

/** Blast result slice the brief reads (structurally `BlastResult`). */
export interface BriefBlastResult {
  changedSymbols: { file: string; name: string; kind: string }[];
  callers: { file: string; symbol: string; viaSymbol: string; line: number }[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }>;
  degraded?: boolean;
  reason?: string;
}

/** One linked issue (structurally `LinkedIssue` of the intent module). */
export interface BriefIssue {
  ref: string;
  title: string | null;
  status: 'fetched' | 'unavailable';
  reason: string | null;
  text: string;
}

export interface BriefProjectDocs {
  docs: ProjectContextDoc[];
  skipped: { path: string; reason: 'missing' | 'not_readable' | 'not_cloned' }[];
}

/** The provider + model chosen for `risk_brief`; `llm()` rejects with `ConfigError` when no key is set. */
export interface BriefModel {
  provider: string;
  model: string;
  llm: () => Promise<LLMProvider>;
}

/** Minimal pino-compatible logger. */
export interface BriefLogger {
  info: (obj: unknown, msg?: string) => void;
}

export interface BriefDeps {
  store: BriefStore;
  /** The stored intent of the PR, or null when none. */
  intent: (workspaceId: string, prId: string) => Promise<PrIntentRecord | null>;
  linkedIssues: (workspaceId: string, prId: string) => Promise<BriefIssue[]>;
  blast: (repoId: string, files: string[]) => Promise<BriefBlastResult>;
  projectDocs: (input: { workspaceId: string; clonePath: string | null }) => Promise<BriefProjectDocs>;
  resolveModel: (workspaceId: string) => Promise<BriefModel>;
  tokenizer: { count(text: string): number };
  /** Epoch milliseconds. */
  now: () => number;
}

export type { BlastRadius };
