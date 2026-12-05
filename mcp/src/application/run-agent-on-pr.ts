import { RESULT_CAP_CHARS, capResult, measure, toReviewOut, type ReviewOut } from '../domain/findings.js';
import {
  E10,
  E11,
  E4,
  E7,
  E8,
  E8c,
  E9,
  apiFailureMessage,
} from '../domain/messages.js';
import { resolveAgent } from '../domain/resolve.js';
import { err, ok, type ApiFailure, type Review } from '../domain/types.js';
import { resolvePrInRepo, resolveRepoByName, type Deps, type UseCaseResult } from './deps.js';

export interface RunProgress {
  elapsedSec: number;
  message: string;
}

export interface RunAgentInput {
  repo: string;
  pr: number;
  agent: string;
  signal?: AbortSignal | undefined;
  /** Called once per poll; the tool turns it into `notifications/progress` when a token exists. */
  onProgress?: ((p: RunProgress) => void | Promise<void>) | undefined;
}

export type RunAgentOut = ReviewOut & { repo: string; pr: number; hint?: string };

const retryAfterOf = (f: ApiFailure): number | undefined | null =>
  f.kind === 'http' && f.status === 429 ? (f.retryAfter ?? undefined) : null; // null = not rate limited

/**
 * Create the run, wait for it (poll `/runs`), then read its review by `run_id`.
 * Safe because the server writes the review and findings before it marks the run
 * `done`. Abort or timeout stop the wait but never cancel the server run (P7).
 */
export async function runAgentOnPr(d: Deps, i: RunAgentInput): Promise<UseCaseResult<RunAgentOut>> {
  const sig = i.signal ? { signal: i.signal } : {};

  // repo -> agent -> PR: cheap local checks first; the PR list may sync from GitHub.
  const repo = await resolveRepoByName(d, i.repo, i.signal);
  if (!repo.ok) return repo;
  const repoName = repo.value.full_name;

  const agents = await d.port.listAgents(sig);
  if (!agents.ok) return err(apiFailureMessage(agents.error));
  const agent = resolveAgent(agents.value, i.agent);
  if (!agent.ok) return agent;

  const pull = await resolvePrInRepo(d, repo.value, i.pr, i.signal);
  if (!pull.ok) return pull;
  const prId = pull.value.id;

  // Same path as the UI (open the PR, then Run): refreshes the PR's files server-side.
  const detail = await d.port.getPull(prId, sig);
  if (!detail.ok) return err(apiFailureMessage(detail.error));

  const started = await d.port.startRun(prId, agent.value.id, sig);
  if (!started.ok) {
    const f = started.error;
    const limited = retryAfterOf(f);
    if (limited !== null) return err(E7(limited));
    if (f.kind === 'http') return err(E4(f.code, f.message));
    return err(apiFailureMessage(f));
  }
  const run = started.value.runs[0];
  if (!run) return err(E4('empty_response', 'the server started no run'));
  const runId = run.run_id;
  const name = agent.value.name;

  const startedAt = d.now();
  const deadline = startedAt + d.config.runTimeoutMs;
  const abortedMsg = () => E11(runId, repoName, i.pr, name);

  for (;;) {
    if (i.signal?.aborted) return err(abortedMsg());

    const runs = await d.port.listRuns(prId, sig);
    if (!runs.ok) {
      if (i.signal?.aborted) return err(abortedMsg());
      const limited = retryAfterOf(runs.error);
      if (limited !== null && d.now() < deadline) {
        await d.sleep((limited ?? 5) * 1000, i.signal);
        continue;
      }
      return err(apiFailureMessage(runs.error));
    }

    const row = runs.value.find((r) => r.run_id === runId);
    if (row?.status === 'done') break;
    if (row?.status === 'failed') return err(E8(name, runId, row.error ?? 'unknown error'));
    if (row?.status === 'cancelled') return err(E8c(runId));

    if (d.now() >= deadline) {
      return err(E10(name, runId, Math.round(d.config.runTimeoutMs / 60_000), repoName, i.pr));
    }
    const elapsedSec = Math.round((d.now() - startedAt) / 1000);
    await i.onProgress?.({ elapsedSec, message: `${name} is reviewing ${repoName}#${i.pr} (${elapsedSec}s)` });
    await d.sleep(d.config.pollMs, i.signal);
  }

  const review = await findReview(d, prId, runId, i.signal);
  if (!review.ok) return review;
  if (!review.value) return err(E9('GET', '/pulls/:id/reviews', `no review for run ${runId}`));

  const out = toReviewOut(review.value, { minSeverity: 'SUGGESTION', limit: 1000, format: 'concise' });
  const base = { repo: repoName, pr: i.pr };
  const capped = capResult([out], (rs) => measure({ ...base, ...(rs[0] as ReviewOut), reviews: rs, hint: 'x'.repeat(160) }), RESULT_CAP_CHARS);
  const final = capped.reviews[0] as ReviewOut;
  return ok({ ...final, ...base, ...(capped.hint ? { hint: capped.hint } : {}) });
}

/** The review row for `runId`; retried once after one poll interval (see P5 known lag). */
async function findReview(d: Deps, prId: string, runId: string, signal?: AbortSignal): Promise<UseCaseResult<Review | undefined>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const r = await d.port.listReviews(prId, { ...(signal ? { signal } : {}) });
    if (!r.ok) return err(apiFailureMessage(r.error));
    const hit = r.value.find((x) => x.run_id === runId && x.kind === 'review');
    if (hit) return ok(hit);
    if (attempt === 0) await d.sleep(d.config.pollMs, signal);
  }
  return ok(undefined);
}
