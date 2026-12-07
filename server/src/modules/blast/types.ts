/**
 * Ports for the blast module. Services depend on these interfaces only;
 * `repository.ts` implements `BlastStore` with Drizzle and `Container` wires
 * the facade and GitHub resolver in.
 */
import type { BlastLimits, GitHubClient } from '@devdigest/shared';
import type { RepoIntel } from '../repo-intel/types.js';

export interface BlastPullRow {
  id: string;
  repoId: string;
  number: number;
  headSha: string;
}

export interface BlastStore {
  /** Workspace-scoped PR lookup (tenancy guard). */
  getPull(workspaceId: string, prId: string): Promise<BlastPullRow | null>;
  listChangedFiles(prId: string): Promise<string[]>;
  getRepo(repoId: string): Promise<{ owner: string; name: string } | null>;
}

/** The only facade surface blast may touch: no clone/ripgrep methods. */
export type BlastRepoIntel = Pick<RepoIntel, 'getBlastRadius' | 'getIndexState'>;

/** Minimal pino-compatible logger (structurally `req.log`). */
export interface BlastLogger {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
}

export type { BlastLimits };

export interface BlastDeps {
  store: BlastStore;
  repoIntel: BlastRepoIntel;
  repoIntelEnabled: boolean;
  limits: BlastLimits;
  now: () => number;
}

export interface PriorPrsDeps {
  store: BlastStore;
  /** Rejects with `ConfigError` when no GitHub token is configured. */
  github: () => Promise<GitHubClient>;
  now: () => number;
}
