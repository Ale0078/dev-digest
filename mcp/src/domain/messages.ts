import type { ApiFailure } from './types.js';

/**
 * Forward-leading failure texts (E1-E12). Pinned by tests: every message says what
 * happened and what to do next. Pure; no MCP or HTTP knowledge.
 */

const list = (xs: readonly string[]): string => (xs.length > 0 ? xs.join(', ') : 'none');

export const E1 = (url: string) =>
  `DevDigest API is not reachable at ${url}. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.`;

export const E1h = (url: string) =>
  `DevDigest API rejected the host in ${url} (forbidden_host). Use http://127.0.0.1:3001 or add the hostname to API_ALLOWED_HOSTS in server/.env.`;

export const E2 = (repo: string, available: readonly string[]) =>
  `repo '${repo}' is not added to DevDigest (available: ${list(available)}). Add it in the DevDigest UI (Add repository), then retry.`;

export const E3 = (pr: number, repo: string, imported: readonly number[]) =>
  `PR #${pr} is not imported for ${repo} (imported: ${imported.length > 0 ? imported.slice(0, 10).map((n) => `#${n}`).join(', ') : 'none'}). DevDigest imports open and recently updated PRs from GitHub; set a GitHub token in Settings and open the repo in the UI to sync, then retry.`;

export const E4 = (code: string, message: string) =>
  `DevDigest could not start the run: ${code}: ${message}.`;

export const E5 = (agent: string, names: readonly string[]) =>
  `agent '${agent}' not found; call list_agents (available: ${list(names)}).`;

export const E6 = (agent: string, ids: readonly string[]) =>
  `agent name '${agent}' matches ${ids.length} agents (${ids.join(', ')}); pass the agent id from list_agents.`;

export const E7 = (retryAfter: number | undefined) =>
  `DevDigest rate limit reached (max 10 review runs per minute). Wait ${retryAfter ?? 60}s, then retry.`;

export const E8 = (agent: string, runId: string, error: string) =>
  `agent '${agent}' run ${runId} failed: ${error}. If the error mentions an API key or model, fix it in DevDigest Settings, then call run_agent_on_pr again.`;

export const E8c = (runId: string) =>
  `run ${runId} was cancelled in DevDigest. Call run_agent_on_pr again to start a new run.`;

export const E9 = (method: string, route: string, issue: string) =>
  `DevDigest API returned an unexpected response for ${method} ${route} (${issue}); mcp/ may be out of date with the server. Check the server version.`;

export const E10 = (agent: string, runId: string, minutes: number, repo: string, pr: number) =>
  `agent '${agent}' is still running after ${minutes} min (run ${runId}); it keeps running in DevDigest. Call get_findings(repo='${repo}', pr=${pr}, agent='${agent}') in a few minutes.`;

export const E11 = (runId: string, repo: string, pr: number, agent: string) =>
  `Stopped waiting (request cancelled); run ${runId} keeps running in DevDigest. Call get_findings(repo='${repo}', pr=${pr}, agent='${agent}') later.`;

export const E12 = (repo: string, pr: number, agent: string | undefined, running: readonly string[]) =>
  `No completed review for ${repo}#${pr}${agent ? ` by agent '${agent}'` : ''}${running.length > 0 ? `; running now: ${running.join(', ')}` : ''}. Call run_agent_on_pr(repo='${repo}', pr=${pr}, agent=…) to create one.`;

export const truncationHint = (shown: number, total: number) =>
  `Showing ${shown} of ${total} findings. Narrow the query: get_findings(repo, pr, agent, min_severity='WARNING', limit=10).`;

export const blastDegradedHint = (reason: string) =>
  `Blast radius may be incomplete: the repo index is degraded (${reason}). Resync the repo in the DevDigest UI (PR Overview, Blast radius, Resync) or wait for indexing, then retry.`;

export const blastTruncationHint = (shown: number, total: number) =>
  `Showing ${shown} of ${total} changed symbols with callers (highest rank first). Open the PR in the DevDigest UI for the full map.`;

export const noAgents = 'No agents configured. Create one in the DevDigest UI (Agents).';

export const noConventions = (repo: string, pending: number) =>
  `No accepted conventions for ${repo}. Extract them in the DevDigest UI (repo → Conventions); extraction makes one LLM call.${pending > 0 ? ` (${pending} pending; pass include_pending=true)` : ''}`;

/** Maps any API failure to its forward-leading text (E1, E1h, E9, generic non-2xx). */
export function apiFailureMessage(f: ApiFailure): string {
  switch (f.kind) {
    case 'unreachable':
      return E1(f.url);
    case 'forbidden_host':
      return E1h(f.url);
    case 'bad_shape':
      return E9(f.method, f.route, f.issue);
    case 'http':
      return `DevDigest API error ${f.status} ${f.code}: ${f.message}.`;
  }
}
