import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
export const IntentConfidence = z.enum(['high', 'medium', 'low']);
export type IntentConfidence = z.infer<typeof IntentConfidence>;

export const Intent = z.object({
  summary: z.string(),
  in_scope: z.array(z.string()).max(8),
  out_of_scope: z.array(z.string()).max(8),
  risk_areas: z.array(z.string()).max(6),
});
export type Intent = z.infer<typeof Intent>;

/** LLM output schema of the intent classifier (string lengths are truncated in code). */
export const IntentClassification = Intent.extend({
  confidence: IntentConfidence,
  missing_context: z.array(z.string()).max(6),
});
export type IntentClassification = z.infer<typeof IntentClassification>;

export const IntentSourceKind = z.enum([
  'pr_title',
  'pr_description',
  'diff_headers',
  'linked_issue',
  'repo_doc',
  'external_link',
  'ticket',
]);
export type IntentSourceKind = z.infer<typeof IntentSourceKind>;

export const IntentSourceStatus = z.enum(['fetched', 'unavailable', 'skipped']);
export type IntentSourceStatus = z.infer<typeof IntentSourceStatus>;

/** One input the classifier saw (or could not see), with its availability. */
export const IntentSource = z.object({
  kind: IntentSourceKind,
  ref: z.string(),
  title: z.string().nullish(),
  status: IntentSourceStatus,
  reason: z.string().nullish(),
  chars: z.number().int(),
});
export type IntentSource = z.infer<typeof IntentSource>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
  /** HTTP endpoints declared in the caller's file (`file_facts.endpoints`). */
  endpoints: z.array(z.string()),
  /** Cron expressions / `job:<kind>` in the caller's file (`file_facts.crons`). */
  crons: z.array(z.string()),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastDegradedReason = z.enum([
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
]);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

export const BlastStats = z.object({
  symbols: z.number().int().min(0),
  callers: z.number().int().min(0),
  endpoints: z.number().int().min(0),
  crons: z.number().int().min(0),
});
export type BlastStats = z.infer<typeof BlastStats>;

export const BlastLimits = z.object({
  max_callers_per_symbol: z.number().int().positive(),
  bfs_depth: z.number().int().positive(),
});
export type BlastLimits = z.infer<typeof BlastLimits>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
  stats: BlastStats,
  degraded: z.boolean(),
  reason: BlastDegradedReason.nullable(),
  /** Index sha the caller line numbers belong to; null when no index. */
  indexed_sha: z.string().nullable(),
  limits: BlastLimits,
});
export type BlastRadius = z.infer<typeof BlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Composed PR Brief (pr_brief.json) ----
export const ReviewFocusItem = z.object({
  file: z.string(),
  line: z.number().int(),
  reason: z.string(),
});
export type ReviewFocusItem = z.infer<typeof ReviewFocusItem>;

/** LLM output schema of the brief call. Caps (8 of each) are applied in code, never as `.max()`. */
export const BriefModelOutput = z.object({
  summary: z.string(),
  risks: z.array(Risk),
  review_focus: z.array(ReviewFocusItem),
});
export type BriefModelOutput = z.infer<typeof BriefModelOutput>;

export const PrBrief = z.object({
  summary: z.string(),
  intent: Intent.optional(),
  risks: Risks,
  review_focus: z.array(ReviewFocusItem),
  history: PrHistory.optional(),
});
export type PrBrief = z.infer<typeof PrBrief>;

export const BriefInputKind = z.enum([
  'pr_title',
  'pr_description',
  'intent',
  'blast_radius',
  'blast_files',
  'diff_stats',
  'linked_issue',
  'project_doc',
]);
export type BriefInputKind = z.infer<typeof BriefInputKind>;

export const BriefInputStatus = z.enum(['used', 'truncated', 'stale', 'degraded', 'missing']);
export type BriefInputStatus = z.infer<typeof BriefInputStatus>;

/** One input of the brief call (or one that could not be used), with its status. */
export const BriefInput = z.object({
  kind: BriefInputKind,
  ref: z.string(),
  status: BriefInputStatus,
  reason: z.string().nullable(),
  tokens: z.number().int(),
});
export type BriefInput = z.infer<typeof BriefInput>;

/** What is stored in `pr_brief.json`. */
export const StoredPrBrief = PrBrief.extend({
  head_sha: z.string(),
  provider: z.string(),
  model: z.string(),
  attempts: z.number().int(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
  generation_ms: z.number().int(),
  generated_at: z.string(),
  inputs: z.array(BriefInput),
});
export type StoredPrBrief = z.infer<typeof StoredPrBrief>;

/** API record: the stored brief plus the PR id and the stale flag (head SHA moved on). */
export const PrBriefRecord = StoredPrBrief.extend({
  pr_id: z.string(),
  stale: z.boolean(),
});
export type PrBriefRecord = z.infer<typeof PrBriefRecord>;

export const PrBriefResponse = z.object({
  brief: PrBriefRecord.nullable(),
});
export type PrBriefResponse = z.infer<typeof PrBriefResponse>;
