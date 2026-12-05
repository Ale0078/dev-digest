import {
  capResult,
  latestReviews,
  measure,
  toReviewOut,
  RESULT_CAP_CHARS,
  type ResponseFormat,
  type ReviewOut,
} from '../domain/findings.js';
import { E12, apiFailureMessage } from '../domain/messages.js';
import { resolveAgent } from '../domain/resolve.js';
import { err, ok, type Severity } from '../domain/types.js';
import { resolveTarget, type Deps, type UseCaseResult } from './deps.js';

export interface GetFindingsInput {
  repo: string;
  pr: number;
  agent?: string | undefined;
  min_severity: Severity;
  limit: number;
  response_format: ResponseFormat;
  signal?: AbortSignal;
}

export interface GetFindingsOut {
  repo: string;
  pr: number;
  reviews: ReviewOut[];
  running: string[];
  hint?: string;
}

export async function getFindings(d: Deps, i: GetFindingsInput): Promise<UseCaseResult<GetFindingsOut>> {
  const sig = i.signal ? { signal: i.signal } : {};
  const target = await resolveTarget(d, i.repo, i.pr, i.signal);
  if (!target.ok) return target;

  let agentId: string | undefined;
  if (i.agent) {
    const agents = await d.port.listAgents(sig);
    if (!agents.ok) return err(apiFailureMessage(agents.error));
    const a = resolveAgent(agents.value, i.agent);
    if (!a.ok) return a;
    agentId = a.value.id;
  }

  const [reviews, active] = await Promise.all([d.port.listReviews(target.value.prId, sig), d.port.listActiveRuns(target.value.prId, sig)]);
  if (!reviews.ok) return err(apiFailureMessage(reviews.error));
  if (!active.ok) return err(apiFailureMessage(active.error));

  const running = active.value.map((r) => r.agent_name ?? r.run_id);
  const latest = latestReviews(reviews.value).filter((r) => agentId === undefined || r.agent_id === agentId);
  if (latest.length === 0) return err(E12(target.value.repoName, i.pr, i.agent, running));

  const outs = latest.map((r) =>
    toReviewOut(r, { minSeverity: i.min_severity, limit: i.limit, format: i.response_format }),
  );
  const base = { repo: target.value.repoName, pr: i.pr, running };
  const capped = capResult(outs, (rs) => measure({ ...base, reviews: rs, hint: 'x'.repeat(160) }), RESULT_CAP_CHARS);
  return ok({ ...base, reviews: capped.reviews, ...(capped.hint ? { hint: capped.hint } : {}) });
}
