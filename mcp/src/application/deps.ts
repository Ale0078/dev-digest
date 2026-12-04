import type { Config } from '../config.js';
import type { Logger } from '../log.js';
import { err, ok, type Result } from '../domain/types.js';
import { resolvePr, resolveRepo } from '../domain/resolve.js';
import { apiFailureMessage } from '../domain/messages.js';
import type { DevDigestPort } from '../ports.js';

/** Everything a use case needs; time and sleeping are injected so tests never wait. */
export interface Deps {
  port: DevDigestPort;
  config: Pick<Config, 'pollMs' | 'runTimeoutMs'>;
  /** Resolves after `ms`, or early when `signal` aborts. */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  now: () => number;
  log: Logger;
}

/** A use case outcome: data, or a forward-leading message for the caller to show. */
export type UseCaseResult<T> = Result<T, string>;

export async function resolveRepoByName(
  d: Deps,
  repo: string,
  signal?: AbortSignal,
): Promise<UseCaseResult<{ id: string; full_name: string }>> {
  const repos = await d.port.listRepos({ ...(signal ? { signal } : {}) });
  if (!repos.ok) return err(apiFailureMessage(repos.error));
  return resolveRepo(repos.value, repo);
}

/** Resolved repo -> its PR by number (the list route may sync from GitHub, so call it last). */
export async function resolvePrInRepo(
  d: Deps,
  repo: { id: string; full_name: string },
  pr: number,
  signal?: AbortSignal,
): Promise<UseCaseResult<{ id: string; number: number }>> {
  const pulls = await d.port.listPulls(repo.id, { ...(signal ? { signal } : {}) });
  if (!pulls.ok) return err(apiFailureMessage(pulls.error));
  return resolvePr(pulls.value, repo.full_name, pr);
}

/** repo "owner/name" + PR number -> `{ repoName, prId }`. */
export async function resolveTarget(
  d: Deps,
  repo: string,
  pr: number,
  signal?: AbortSignal,
): Promise<UseCaseResult<{ repoName: string; prId: string }>> {
  const r = await resolveRepoByName(d, repo, signal);
  if (!r.ok) return r;
  const p = await resolvePrInRepo(d, r.value, pr, signal);
  if (!p.ok) return p;
  return ok({ repoName: r.value.full_name, prId: p.value.id });
}
