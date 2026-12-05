import type {
  ActiveRun,
  Agent,
  ApiFailure,
  BlastMap,
  Convention,
  PrMeta,
  Repo,
  Result,
  Review,
  RunStart,
  RunSummary,
} from './domain/types.js';

export interface CallOptions {
  /** Aborts the HTTP call (the caller's MCP request signal). */
  signal?: AbortSignal;
}

type R<T> = Promise<Result<T, ApiFailure>>;

/** The DevDigest API as the use cases see it. Implemented by `adapters/http-api.ts`. */
export interface DevDigestPort {
  listRepos(o?: CallOptions): R<Repo[]>;
  listAgents(o?: CallOptions): R<Agent[]>;
  /** Also syncs PRs from GitHub when a token is set (server side). */
  listPulls(repoId: string, o?: CallOptions): R<PrMeta[]>;
  /** Opening the PR refreshes its files server-side (what the UI does before Run). */
  getPull(prId: string, o?: CallOptions): R<null>;
  startRun(prId: string, agentId: string, o?: CallOptions): R<RunStart>;
  listRuns(prId: string, o?: CallOptions): R<RunSummary[]>;
  listActiveRuns(prId: string, o?: CallOptions): R<ActiveRun[]>;
  /** Newest first. */
  listReviews(prId: string, o?: CallOptions): R<Review[]>;
  listConventions(repoId: string, o?: CallOptions): R<Convention[]>;
  /** Precomputed blast radius of a PR (reads the repo index server side; no LLM). */
  getBlast(prId: string, o?: CallOptions): R<BlastMap>;
}
