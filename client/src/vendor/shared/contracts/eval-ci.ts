import { z } from 'zod';
import { Verdict, Finding } from './findings.js';
import {
  EvalRun,
  EvalCase,
  EvalExpectation,
  EvalExpectations,
  EvalRunStatus,
  Conformance,
  Provider,
  CiFailOn,
} from './knowledge.js';

/**
 * A4 — Eval / CI / Compose / Conformance API contracts (L06).
 *
 * These EXTEND the barrel; they do not modify existing contract files. The base
 * `EvalRun`, `EvalCase`, `EvalOwnerKind`, `Conformance` live in `knowledge.ts`;
 * here we add the *API-facing* request/response shapes (records persisted in
 * `eval_runs`, `composed_reviews`, `ci_installations`, `ci_runs`,
 * `conformance_checks`) plus the eval-dashboard aggregate.
 */

// ===========================================================================
// Eval — case input + run record + dashboard
// ===========================================================================

/** Create payload for an eval case (id, agent and owner resolved by the route). */
export const EvalCaseInput = z.object({
  name: z.string().min(1),
  input_diff: z.string(),
  pr_title: z.string(),
  pr_body: z.string().default(''),
  expectations: EvalExpectations,
  notes: z.string().nullish(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

export const EvalCaseUpdate = z.object({
  name: z.string().min(1),
  expectations: EvalExpectations,
  notes: z.string().nullish(),
});
export type EvalCaseUpdate = z.infer<typeof EvalCaseUpdate>;

export const EvalCaseFromFinding = z.object({
  name: z.string().min(1),
});
export type EvalCaseFromFinding = z.infer<typeof EvalCaseFromFinding>;

export const EvalCaseResult = z.enum(['passed', 'failed', 'error', 'never_run']);
export type EvalCaseResult = z.infer<typeof EvalCaseResult>;

export const EvalCaseList = z.object({
  dataset_version: z.number().int(),
  cases: z.array(EvalCase.extend({ last_result: EvalCaseResult })),
});
export type EvalCaseList = z.infer<typeof EvalCaseList>;

export const EvalExpectationOutcome = EvalExpectation.innerType().extend({
  outcome: z.enum(['found', 'missed', 'hit', 'not_hit']),
});
export type EvalExpectationOutcome = z.infer<typeof EvalExpectationOutcome>;

/** Result of one case inside a run. */
export const EvalRunResult = z.object({
  case_id: z.string().nullable(),
  case_name: z.string(),
  status: z.enum(['passed', 'failed', 'error']),
  expectations: z.array(EvalExpectationOutcome),
  findings: z.array(Finding),
  invalid_citations: z.array(z.object({ finding: Finding, reason: z.string() })),
  unlabeled_findings: z.number().int(),
  returned_findings: z.number().int(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
});
export type EvalRunResult = z.infer<typeof EvalRunResult>;

/** A run with its per-case results. */
export const EvalRunRecord = EvalRun.extend({
  results: z.array(EvalRunResult),
});
export type EvalRunRecord = z.infer<typeof EvalRunRecord>;

export const EvalRunStart = z.object({
  run_id: z.string(),
  status: EvalRunStatus,
});
export type EvalRunStart = z.infer<typeof EvalRunStart>;

/** One point on the trend (per run, chronological). */
export const EvalTrendPoint = z.object({
  run_id: z.string(),
  started_at: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

export const EvalAgentRuns = z.object({
  runs: z.array(EvalRun),
  trend: z.array(EvalTrendPoint),
});
export type EvalAgentRuns = z.infer<typeof EvalAgentRuns>;

export const EvalDashboard = z.object({
  agents: z.array(
    z.object({
      agent_id: z.string(),
      agent_name: z.string(),
      model: z.string(),
      last_run: EvalRun,
    }),
  ),
  recent_runs: z.array(EvalRun),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

// ===========================================================================
// Compose Review
// ===========================================================================

export const ComposeReviewInput = z.object({
  /** Finding ids to fold into the draft (optional — body may be hand-written). */
  finding_ids: z.array(z.string()).default([]),
  /** Editable markdown body. If omitted, the server composes one from findings. */
  body: z.string().nullish(),
  verdict: Verdict.default('comment'),
  /** When true, attach selected findings as inline comments (path+line+body). */
  inline_comments: z.boolean().default(false),
});
export type ComposeReviewInput = z.infer<typeof ComposeReviewInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type ComposeReviewInputBody = z.input<typeof ComposeReviewInput>;

/** A persisted composed review (mirrors the `composed_reviews` row). */
export const ComposedReview = z.object({
  id: z.string(),
  pr_id: z.string(),
  body: z.string(),
  verdict: Verdict.nullable(),
  posted_at: z.string().nullable(),
  github_review_id: z.string().nullable(),
});
export type ComposedReview = z.infer<typeof ComposedReview>;

/** A preview (no GitHub side-effect) of what would be posted. */
export const ComposeReviewPreview = z.object({
  body: z.string(),
  verdict: Verdict,
  inline_comments: z.array(
    z.object({ path: z.string(), line: z.number().int(), body: z.string() }),
  ),
});
export type ComposeReviewPreview = z.infer<typeof ComposeReviewPreview>;

// ===========================================================================
// Export-to-CI + CI Runs
// ===========================================================================

export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export type CiTarget = z.infer<typeof CiTarget>;

/** One generated file in the CI bundle (path + editable contents). */
export const CiFile = z.object({
  path: z.string(),
  contents: z.string(),
  editable: z.boolean().default(true),
});
export type CiFile = z.infer<typeof CiFile>;

/**
 * AgentManifest — the agent contract shared by the studio and the CI runner.
 *
 * The studio (`CiService.agentYaml`) WRITES this shape to
 * `.devdigest/<agent-slug>/agents/<agent-slug>.yaml`; the agent-runner READS it. Keeping one Zod
 * schema for both ends guarantees the formats never drift. `skills` are slugs
 * resolved to `.devdigest/<agent-slug>/skills/<skill-slug>.md`.
 */
export const AgentManifest = z.object({
  name: z.string().min(1),
  provider: Provider.default('openrouter'),
  model: z.string().min(1),
  system_prompt: z.string(),
  // Tolerate both a missing key and an explicit `null` (YAML `skills:` with no
  // value parses to null, which `.default([])` does NOT catch) — normalize both
  // to an empty array so manifests without skills validate cleanly.
  skills: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  strategy: z.enum(['auto', 'single-pass', 'map-reduce']).default('auto'),
  // CI gate policy (see CiFailOn) — when the posted review should BLOCK
  // (REQUEST_CHANGES + fail the check) vs just comment. Default: block on critical.
  ci_fail_on: CiFailOn.default('critical'),
});
export type AgentManifest = z.infer<typeof AgentManifest>;
/** Caller-facing input type — `.default()` fields stay optional. */
export type AgentManifestInput = z.input<typeof AgentManifest>;

export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export type CiTrigger = z.infer<typeof CiTrigger>;

export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export type CiPostAs = z.infer<typeof CiPostAs>;

/** Stable error codes of the CI export / refresh endpoints (thrown as AppError subclasses). */
export const CiErrorCode = z.enum([
  'ci_runner_unavailable',
  'ci_provider_unsupported',
  'ci_export_in_progress',
  'github_token_missing',
  'github_workflow_scope',
  'github_actions_forbidden',
  'github_unavailable',
  'github_error',
]);
export type CiErrorCode = z.infer<typeof CiErrorCode>;

const WORKFLOW_MAX_BYTES = 65_536;

/** Request body for `POST /agents/:id/export-ci` (and `/export-ci/zip`). */
export const CiExportInput = z.object({
  repo: z.string().min(1), // "owner/name"
  target: CiTarget.default('gha'),
  /** "open_pr" opens a PR with the files; "files" is served by `/export-ci/zip`. */
  action: z.enum(['open_pr', 'files']).default('open_pr'),
  post_as: CiPostAs.default('github_review'),
  triggers: z.array(CiTrigger).min(1).default(['opened', 'synchronize']),
  /** Ignored: the server uses the repository's default branch. */
  base: z.string().optional(),
  /** Edited workflow text; replaces the generated workflow file when present. */
  workflow: z
    .string()
    .refine((s) => new TextEncoder().encode(s).length <= WORKFLOW_MAX_BYTES, {
      message: 'workflow exceeds 64 KB',
    })
    .optional(),
});
export type CiExportInput = z.infer<typeof CiExportInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type CiExportInputBody = z.input<typeof CiExportInput>;

/** Request body for `POST /agents/:id/ci/preview`. */
export const CiPreviewInput = CiExportInput.pick({ repo: true, triggers: true, post_as: true });
export type CiPreviewInput = z.infer<typeof CiPreviewInput>;
export type CiPreviewInputBody = z.input<typeof CiPreviewInput>;

/** Response of `POST /agents/:id/ci/preview`. */
export const CiPreview = z.object({ files: z.array(CiFile) });
export type CiPreview = z.infer<typeof CiPreview>;

/** A persisted CI installation (mirrors `ci_installations`). */
export const CiInstallation = z.object({
  id: z.string(),
  agent_id: z.string(),
  repo: z.string(),
  /** Fixed at the first export; names the agent's folder, branch and workflow file. */
  slug: z.string(),
  target_type: CiTarget,
  installed_at: z.string(),
  pr_url: z.string().nullable(),
  ci_fail_on: CiFailOn,
  triggers: z.array(CiTrigger),
  post_as: CiPostAs,
  last_synced_at: z.string().nullable(),
  last_error: z.object({ code: z.string(), message: z.string() }).nullable(),
});
export type CiInstallation = z.infer<typeof CiInstallation>;

/** Response of `POST /agents/:id/export-ci`. */
export const CiExport = z.object({
  installation: CiInstallation,
  files: z.array(CiFile),
  pr_url: z.string().nullable(),
});
export type CiExport = z.infer<typeof CiExport>;

/** One CI run as listed on the CI Runs page and the agent's CI tab (an `agent_runs` row, source 'ci'). */
export const CiRunListItem = z.object({
  id: z.string(),
  ran_at: z.string(),
  repo: z.string(),
  pr_number: z.number().int().nullable(),
  pr_url: z.string().nullable(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  verdict: z.enum(['request_changes', 'comment']).nullable(),
  findings_count: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  status: z.enum(['running', 'done', 'failed']),
  error: z.string().nullable(),
  actions_url: z.string(),
  github_run_id: z.number(),
  run_attempt: z.number().int(),
});
export type CiRunListItem = z.infer<typeof CiRunListItem>;

export const CiRunListPage = z.object({
  items: z.array(CiRunListItem),
  page: z.number().int(),
  page_size: z.number().int(),
  has_next: z.boolean(),
  last_synced_at: z.string().nullable(),
});
export type CiRunListPage = z.infer<typeof CiRunListPage>;

/** Response of `GET /agents/:id/ci`. */
export const AgentCiOverview = z.object({
  installations: z.array(CiInstallation.extend({ latest_run: CiRunListItem.nullable() })),
  /** Other agents installed per repository, shown as information only (AC-83). */
  taken_repos: z.array(z.object({ repo: z.string(), agent_name: z.string().nullable() })),
  runs: CiRunListPage,
});
export type AgentCiOverview = z.infer<typeof AgentCiOverview>;

/** Response of `POST /ci/refresh`. */
export const CiRefreshResult = z.object({
  installations: z.array(
    z.object({
      id: z.string(),
      repo: z.string(),
      last_synced_at: z.string().nullable(),
      last_error: z.object({ code: z.string(), message: z.string() }).nullable(),
    }),
  ),
});
export type CiRefreshResult = z.infer<typeof CiRefreshResult>;

export const CiRunStatus = z.enum(['succeeded', 'failed', 'no_findings', 'running']);
export type CiRunStatus = z.infer<typeof CiRunStatus>;

/** @deprecated Unused; CI runs are `agent_runs` rows (see `CiRunListItem`). */
export const CiRun = z.object({
  id: z.string(),
  ci_installation_id: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  ran_at: z.string().nullable(),
  status: z.string().nullable(),
  findings_count: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  github_url: z.string().nullable(),
  source: z.string().nullable(),
  agent: z.string().nullish(),
  duration_s: z.number().nullish(),
});
export type CiRun = z.infer<typeof CiRun>;

/**
 * The artifact shape uploaded by the CI action (`devdigest-result.json`).
 * Ingested back on refresh to populate `ci_runs` (L06).
 */
export const CiResultArtifact = z.object({
  findings_count: z.number().int(),
  critical: z.number().int().nullish(),
  warning: z.number().int().nullish(),
  suggestion: z.number().int().nullish(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullish(),
  agent: z.string(),
  version: z.string().nullish(),
  pr_number: z.number().int().nullish(),
});
export type CiResultArtifact = z.infer<typeof CiResultArtifact>;

// ===========================================================================
// Conformance (PRD ↔ PR) — API record (the analysis shape is `Conformance`)
// ===========================================================================

/** Request body for `POST /pulls/:id/conformance`. */
export const ConformanceInput = z.object({
  /** Spec path/id to compare against; if omitted, the first available spec. */
  spec: z.string().nullish(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']).nullish(),
  model: z.string().nullish(),
});
export type ConformanceInput = z.infer<typeof ConformanceInput>;

/** A persisted conformance check (mirrors `conformance_checks` + the report). */
export const ConformanceReport = z.object({
  id: z.string(),
  pr_id: z.string(),
  report: Conformance,
});
export type ConformanceReport = z.infer<typeof ConformanceReport>;

// ===========================================================================
// Hooks (Secret-Leak + Phantom-API detectors) — emit grounding-exempt findings
// ===========================================================================

export const HookKind = z.enum(['secret_leak', 'phantom']);
export type HookKind = z.infer<typeof HookKind>;

/** Result of running the built-in detectors over a PR. */
export const HookScanResult = z.object({
  pr_id: z.string(),
  review_id: z.string().nullable(),
  findings: z.array(Finding),
});
export type HookScanResult = z.infer<typeof HookScanResult>;
