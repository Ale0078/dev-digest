import { E2, E3, E5, E6 } from './messages.js';
import { err, ok, type Agent, type PrMeta, type Repo, type Result } from './types.js';

/** Case-insensitive match on `full_name` (unique per workspace). */
export function resolveRepo(repos: readonly Repo[], input: string): Result<Repo, string> {
  const want = input.toLowerCase();
  const hit = repos.find((r) => r.full_name.toLowerCase() === want);
  return hit ? ok(hit) : err(E2(input, repos.map((r) => r.full_name)));
}

/**
 * C17: agent names are not unique. Exact id first, then case-insensitive exact
 * name; several name matches ask for the id. Only a resolved uuid is sent on.
 */
export function resolveAgent(agents: readonly Agent[], input: string): Result<Agent, string> {
  const byId = agents.find((a) => a.id === input);
  if (byId) return ok(byId);
  const want = input.toLowerCase();
  const byName = agents.filter((a) => a.name.toLowerCase() === want);
  if (byName.length === 1 && byName[0]) return ok(byName[0]);
  if (byName.length > 1) return err(E6(input, byName.map((a) => a.id)));
  return err(E5(input, agents.map((a) => a.name)));
}

/** PR number -> internal pull id (the list route is the only number lookup the API has). */
export function resolvePr(
  pulls: readonly PrMeta[],
  repoName: string,
  pr: number,
): Result<{ id: string; number: number }, string> {
  const hit = pulls.find((p) => p.number === pr && p.id);
  if (hit?.id) return ok({ id: hit.id, number: hit.number });
  return err(E3(pr, repoName, pulls.map((p) => p.number)));
}
