import { z } from 'zod';
import { Finding, Verdict } from './findings.js';
import { Intent, IntentConfidence, IntentSource, PrHistory, SmartDiff } from './brief.js';

/**
 * A2 — Review-Core API surface contracts. These extend the core
 * Review/Finding/Intent/SmartDiff contracts with the persisted/transport shapes
 * the reviewer endpoints return. A2 owns this file; the barrel re-exports it.
 *
 * Distinct from `Finding` (the raw LLM-output unit): `FindingRecord` adds the
 * persisted row identity + action timestamps so the UI can render accept/dismiss
 * state and the `review_id` it belongs to.
 */

export const FindingRecord = Finding.extend({
  review_id: z.string(),
  accepted_at: z.string().nullable(),
  dismissed_at: z.string().nullable(),
  eval_case_id: z.string().nullish(),
});
export type FindingRecord = z.infer<typeof FindingRecord>;

/** A persisted review with its kept findings + grounding summary. */
export const ReviewRecord = z.object({
  id: z.string(),
  pr_id: z.string(),
  agent_id: z.string().nullable(),
  run_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  kind: z.enum(['summary', 'review']),
  verdict: Verdict.nullable(),
  summary: z.string().nullable(),
  score: z.number().int().nullable(),
  model: z.string().nullable(),
  grounding: z.string().nullish(),
  created_at: z.string(),
  findings: z.array(FindingRecord),
});
export type ReviewRecord = z.infer<typeof ReviewRecord>;

/**
 * Response of `POST /pulls/:id/review`. Each requested agent produces a run that
 * streams over SSE at `/runs/:runId/events`; clients subscribe per run. The
 * persisted reviews are also returned once the (synchronous) run completes.
 */
export const ReviewRunTarget = z.object({
  run_id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
});
export type ReviewRunTarget = z.infer<typeof ReviewRunTarget>;

export const ReviewRunResponse = z.object({
  pr_id: z.string(),
  runs: z.array(ReviewRunTarget),
  reviews: z.array(ReviewRecord),
  multi_run_id: z.string().optional(), // set only for agentIds requests
});
export type ReviewRunResponse = z.infer<typeof ReviewRunResponse>;

export const MultiRunDetail = z.object({
  id: z.string(),
  pr_id: z.string(),
  repo_id: z.string().uuid(),
  created_at: z.string(),
  run_ids: z.array(z.string()),
});
export type MultiRunDetail = z.infer<typeof MultiRunDetail>;

export const MultiRunSummary = z.object({
  id: z.string(),
  pr_id: z.string(),
  repo_id: z.string().uuid(),
  pr_number: z.number().int(),
  pr_title: z.string(),
  created_at: z.string(),
  agent_count: z.number().int(),
  running_count: z.number().int(),
  failed_count: z.number().int(), // failed + cancelled
});
export type MultiRunSummary = z.infer<typeof MultiRunSummary>;

export const MultiRunListQuery = z.object({ repoId: z.string().uuid() });
export type MultiRunListQuery = z.infer<typeof MultiRunListQuery>;

export const AgentRunEstimate = z.object({
  agent_id: z.string(),
  duration_ms: z.number().nullable(),
  cost_usd: z.number().nullable(),
});
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;

/** Intent persisted for a PR, with provenance and a staleness flag. */
export const PrIntentRecord = Intent.extend({
  pr_id: z.string(),
  confidence: IntentConfidence,
  missing_context: z.array(z.string()),
  sources: z.array(IntentSource),
  head_sha: z.string().nullable(),
  /** True when the PR head moved since the intent was classified. */
  stale: z.boolean(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  updated_at: z.string(),
});
export type PrIntentRecord = z.infer<typeof PrIntentRecord>;

/** Response of `GET /pulls/:id/intent`; `intent` is null before detection. */
export const PrIntentResponse = z.object({ intent: PrIntentRecord.nullable() });
export type PrIntentResponse = z.infer<typeof PrIntentResponse>;

/** Smart-diff response for a PR (the SmartDiff). */
export const SmartDiffResponse = SmartDiff;
export type SmartDiffResponse = z.infer<typeof SmartDiffResponse>;

/** Why `GET /pulls/:id/prior-prs` returned no history. */
export const PriorPrsUnavailableReason = z.enum(['github_not_configured', 'github_error']);
export type PriorPrsUnavailableReason = z.infer<typeof PriorPrsUnavailableReason>;

/** Response of `GET /pulls/:id/prior-prs`. */
export const PriorPrsResponse = PrHistory.extend({
  unavailable_reason: PriorPrsUnavailableReason.nullable(),
});
export type PriorPrsResponse = z.infer<typeof PriorPrsResponse>;
