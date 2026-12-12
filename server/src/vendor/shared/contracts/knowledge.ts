import { z } from 'zod';
import { Severity, FindingCategory } from './findings.js';

/**
 * Conformance, Onboarding, Eval, Memory, Conventions, Skills,
 * Agents and their DTOs.
 */

// ---- Conformance ----
export const ConformanceStatus = z.enum(['implemented', 'missing', 'out_of_scope']);
export type ConformanceStatus = z.infer<typeof ConformanceStatus>;

export const ConformanceItem = z.object({
  requirement: z.string(),
  status: ConformanceStatus,
  evidence_file: z.string().nullish(),
  notes: z.string().nullish(),
});
export type ConformanceItem = z.infer<typeof ConformanceItem>;

export const Conformance = z.object({
  spec_id: z.string(),
  spec_title: z.string(),
  items: z.array(ConformanceItem),
  completeness_pct: z.number().min(0).max(100),
});
export type Conformance = z.infer<typeof Conformance>;

// ---- Onboarding ----
export const OnboardingLink = z.object({
  label: z.string(),
  path: z.string(),
});
export type OnboardingLink = z.infer<typeof OnboardingLink>;

export const OnboardingSection = z.object({
  kind: z.string(),
  title: z.string(),
  body: z.string(), // markdown
  diagram: z.string().nullish(), // mermaid
  links: z.array(OnboardingLink),
});
export type OnboardingSection = z.infer<typeof OnboardingSection>;

export const Onboarding = z.object({
  sections: z.array(OnboardingSection),
});
export type Onboarding = z.infer<typeof Onboarding>;

// ---- Eval ----
export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalExpectationKind = z.enum(['must_find', 'must_not_flag']);
export type EvalExpectationKind = z.infer<typeof EvalExpectationKind>;

export const EvalExpectation = z
  .object({
    kind: EvalExpectationKind,
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1),
    severity: Severity.optional(),
    category: FindingCategory.optional(),
    title: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.start_line > v.end_line) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'start_line must be less than or equal to end_line',
        path: ['end_line'],
      });
    }
  });
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalExpectations = z.array(EvalExpectation).min(1);
export type EvalExpectations = z.infer<typeof EvalExpectations>;

export const EvalCaseStatus = z.enum(['draft', 'confirmed']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalCase = z.object({
  id: z.string(),
  agent_id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  pr_title: z.string(),
  pr_body: z.string(),
  expectations: EvalExpectations,
  notes: z.string().nullable(),
  status: EvalCaseStatus,
  source_finding_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type EvalCase = z.infer<typeof EvalCase>;

// ---- Memory ----
export const MemoryScope = z.enum(['repo', 'global', 'team']);
export type MemoryScope = z.infer<typeof MemoryScope>;

export const MemoryKind = z.enum([
  'decision',
  'convention',
  'preference',
  'fact',
  'learning',
]);
export type MemoryKind = z.infer<typeof MemoryKind>;

export const MemorySource = z.object({
  pr: z.number().int().nullish(),
  context: z.string(),
});
export type MemorySource = z.infer<typeof MemorySource>;

export const MemoryItem = z.object({
  content: z.string(),
  scope: MemoryScope,
  kind: MemoryKind,
  confidence: z.number().min(0).max(1),
  sources: z.array(MemorySource),
});
export type MemoryItem = z.infer<typeof MemoryItem>;

// ---- Skills ----
export const SkillType = z.enum(['rubric', 'convention', 'security', 'custom']);
export type SkillType = z.infer<typeof SkillType>;

// 'imported' = uploaded .md/.zip (M2). 'imported_url' / 'community' stay valid for old rows.
export const SkillSource = z.enum(['manual', 'imported', 'imported_url', 'extracted', 'community']);
export type SkillSource = z.infer<typeof SkillSource>;

export const Skill = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: SkillType,
  source: SkillSource,
  body: z.string(),
  enabled: z.boolean(),
  version: z.number().int(),
  evidence_files: z.array(z.string()).nullish(),
  /** Agents with an ENABLED link to this skill. */
  agent_count: z.number().int(),
  /** Token count of the rendered skill block (same tokenizer as the trace). */
  body_tokens: z.number().int(),
  updated_at: z.string(),
  /** 30-day card summary; null rates when there is no data. */
  stats: z.object({
    pull_rate: z.number().nullable(),
    accept_rate: z.number().nullable(),
  }),
});
export type Skill = z.infer<typeof Skill>;

/** Full snapshot of a skill at one version. name/description/type/message are
 *  absent on rows written before M2. */
export const SkillVersion = z.object({
  skill_id: z.string(),
  version: z.number().int(),
  name: z.string().nullish(),
  description: z.string().nullish(),
  type: SkillType.nullish(),
  body: z.string(),
  message: z.string().nullish(),
  created_at: z.string(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

/** Stats tab (30-day window). Attribution is correlational. */
export const SkillStats = z.object({
  used_by: z.number().int(),
  pull_rate: z.number().nullable(),
  accept_rate: z.number().nullable(),
  findings_30d: z.number().int(),
  agents: z.array(z.object({ id: z.string(), name: z.string() })),
  by_category: z.array(z.object({ category: z.string(), count: z.number().int() })),
});
export type SkillStats = z.infer<typeof SkillStats>;

/** Result of parsing an uploaded .md/.zip. Nothing is persisted. */
export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  ignored_files: z.array(z.string()),
  warnings: z.array(z.string()),
});
export type SkillImportPreview = z.infer<typeof SkillImportPreview>;

export const CommunitySkill = z.object({
  name: z.string(),
  repo: z.string(),
  stars: z.number().int(),
  lang: z.string(),
  desc: z.string(),
});
export type CommunitySkill = z.infer<typeof CommunitySkill>;

// ---- Conventions ----
export const ConventionCandidate = z.object({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  confidence: z.number().min(0).max(1),
  accepted: z.boolean(),
  /** 1-based line range of the snippet in `evidence_path`, located by code on read;
   *  null when the file changed and the snippet is no longer found. */
  evidence_line_start: z.number().int().nullable(),
  evidence_line_end: z.number().int().nullable(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

/** Result of one extraction run (`POST /repos/:id/conventions/extract`). */
export const ConventionExtractResult = z.object({
  /** Every candidate of the repo after the run (accepted ones kept). */
  candidates: z.array(ConventionCandidate),
  /** Files sent to the model (ranked samples + config files). */
  sample_count: z.number().int(),
  /** Model candidates dropped by code because their evidence was not found. */
  dropped_count: z.number().int(),
});
export type ConventionExtractResult = z.infer<typeof ConventionExtractResult>;

// ---- Agents ----
// 'openrouter' routes through the OpenAI-compatible API (OpenAIProvider with a
// custom baseURL) — used by the CI runner for cheap models (DeepSeek/GLM/MiniMax).
export const Provider = z.enum(['openai', 'anthropic', 'openrouter']);
export type Provider = z.infer<typeof Provider>;

// ---- Eval run record (needs Provider) ----
export const EvalSkillSnapshot = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
});
export type EvalSkillSnapshot = z.infer<typeof EvalSkillSnapshot>;

export const EvalConfigSnapshot = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  prompt_version: z.number().int(),
  strategy: z.string(),
  skills: z.array(EvalSkillSnapshot),
});
export type EvalConfigSnapshot = z.infer<typeof EvalConfigSnapshot>;

export const EvalMetrics = z.object({
  recall: z.number().min(0).max(1).nullable(),
  precision: z.number().min(0).max(1).nullable(),
  grounding_pass_rate: z.number().min(0).max(1).nullable(),
  invalid_citations: z.number().int(),
  unlabeled_findings: z.number().int(),
  cases_passed: z.number().int(),
  cases_scored: z.number().int(),
  cases_total: z.number().int(),
});
export type EvalMetrics = z.infer<typeof EvalMetrics>;

export const EvalRunStatus = z.enum(['running', 'done', 'partial', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

/** One eval run of an agent's confirmed cases (the run record, without per-case results). */
export const EvalRun = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  status: EvalRunStatus,
  started_at: z.string(),
  finished_at: z.string().nullable(),
  dataset_version: z.number().int(),
  prompt_version: z.number().int(),
  provider: Provider,
  model: z.string(),
  config: EvalConfigSnapshot,
  cost_usd: z.number().nullable(),
  progress: z.object({ done: z.number().int(), total: z.number().int() }),
  metrics: EvalMetrics,
  error: z.string().nullable(),
});
export type EvalRun = z.infer<typeof EvalRun>;

// Review execution strategy (matches @devdigest/reviewer-core's ReviewStrategy):
//  - single-pass: send the WHOLE diff in ONE model call (default)
//  - map-reduce:  one model call PER changed file (for very large diffs)
//  - auto:        single-pass, switching to map-reduce when the diff is large
export const ReviewStrategy = z.enum(['single-pass', 'map-reduce', 'auto']);
export type ReviewStrategy = z.infer<typeof ReviewStrategy>;

// CI gate policy — when a review should BLOCK (REQUEST_CHANGES + fail the check)
// vs just comment. Deterministic from finding severities, NOT the model's verdict:
//  - never:    never block, always comment (advisory only)
//  - critical: block iff >=1 CRITICAL finding (default)
//  - warning:  block iff >=1 WARNING or CRITICAL finding
//  - any:      block iff >=1 finding of any severity
export const CiFailOn = z.enum(['never', 'critical', 'warning', 'any']);
export type CiFailOn = z.infer<typeof CiFailOn>;

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  enabled: z.boolean(),
  version: z.number().int(),
  strategy: ReviewStrategy.default('single-pass'),
  ci_fail_on: CiFailOn.default('critical'),
  // Inject repo-intel context (repo skeleton + callers + rank note) into this
  // agent's review prompt. Default on; gated again by the global flag.
  repo_intel: z.boolean().default(true),
});
export type Agent = z.infer<typeof Agent>;

export const AgentSkillLink = z.object({
  agent_id: z.string(),
  skill_id: z.string(),
  order: z.number().int(),
  enabled: z.boolean(),
});
export type AgentSkillLink = z.infer<typeof AgentSkillLink>;

// The immutable config snapshot captured in `agent_versions` whenever an agent's
// config changes (everything but `enabled`). Mirrors the shape written by the
// agents repository — provider/model/prompt/output_schema/strategy/gate/repo_intel
// plus the ordered skill ids linked at snapshot time. Used for reproducibility
// (eval replays a past version) and for surfacing an agent's edit history.
export const AgentVersionConfig = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  strategy: ReviewStrategy,
  ci_fail_on: CiFailOn,
  repo_intel: z.boolean(),
  skills: z.array(z.string()),
});
export type AgentVersionConfig = z.infer<typeof AgentVersionConfig>;

export const AgentVersion = z.object({
  agent_id: z.string(),
  version: z.number().int(),
  config: AgentVersionConfig,
  created_at: z.string(),
});
export type AgentVersion = z.infer<typeof AgentVersion>;
