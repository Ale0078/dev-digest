/**
 * @devdigest/reviewer-core — the review engine.
 *
 * Pure review logic shared by the server (local reviews in the studio) and the
 * agent-runner (CI). NO database, GitHub, or filesystem access; the only side
 * effect is an LLM call through an INJECTED LLMProvider (so it is mock-testable).
 *
 * Consumers wire it via a tsconfig path alias (`@devdigest/reviewer-core` →
 * `../reviewer-core/src`) and consume the TypeScript source directly (tsx in
 * dev, vitest in tests, @vercel/ncc bundle in the runner). The package itself
 * never emits JS — its `build` is a type-check.
 */

// Prompt assembly + prompt-injection hardening.
export {
  assemblePrompt,
  wrapUntrusted,
  renderSkillBlock,
  type SkillBlockInput,
  type PromptParts,
  type ProjectContextDoc,
  type AssembledPrompt,
} from './prompt.js';

// Intent layer: classifier prompt + call, injected-block rendering, scope filter.
export {
  summarizeDiffForIntent,
  buildIntentMessages,
  classifyIntent,
  renderIntentBlock,
  INTENT_SYSTEM_PROMPT,
  type IntentSourceInput,
  type IntentClassifierInput,
  type ClassifyIntentArgs,
  type ClassifyIntentResult,
} from './intent.js';
// PR brief: prompt, budget fit, one structured call, output grounding.
export {
  BRIEF_SYSTEM_PROMPT,
  buildBriefMessages,
  fitBriefInput,
  generateBrief,
  groundBrief,
  parseRiskRef,
  type BriefFileFact,
  type BriefPromptInput,
  type FitBriefInputOptions,
  type FitBriefInputResult,
  type GenerateBriefArgs,
  type GenerateBriefResult,
  type GroundBriefOptions,
} from './brief.js';
export { applyScopeFilter, isSeriousFinding, type ScopeFilterResult } from './scope-filter.js';

// Citation grounding — the mandatory mechanical gate for diff findings.
export { groundFindings, groundingSummary, type GroundingResult } from './grounding.js';

// Structured-output helpers (Zod → JSON Schema + parse-with-repair).
export {
  toJsonSchema,
  extractJson,
  parseWithRepair,
  type JsonSchema,
  type ParseResult,
} from './llm/structured.js';

// Map-reduce helpers (reduce partials, slice a file's diff).
export { reduceReviews, sliceDiff } from './review/reduce.js';

// The engine entry point: given (diff + resolved agent inputs + LLM) → grounded Review.
export {
  reviewPullRequest,
  DEFAULT_MAP_THRESHOLD_LINES,
  DEFAULT_REVIEW_MAX_RETRIES,
  type ReviewInput,
  type ReviewOutcome,
  type ReviewEvent,
  type ReviewStrategy,
  type ReviewMode,
} from './review/run.js';

// Output: grounded Review → GitHubReviewPayload (body + inline comments + event).
export {
  toReviewPayload,
  gateTriggered,
  countBlockers,
  type ToReviewOptions,
} from './output/to-review.js';

// The single OpenAI-compatible structured provider (OpenRouter), shared by the
// CI runner and the server's openrouter path. Owns session grouping + guards.
export { OpenRouterProvider, type OpenRouterProviderOptions } from './llm/openrouter.js';
