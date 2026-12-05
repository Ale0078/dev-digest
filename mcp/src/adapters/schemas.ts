import { z } from 'zod';
import type {
  ActiveRun,
  Agent,
  BlastMap,
  Convention,
  Finding,
  PrMeta,
  Repo,
  Review,
  RunStart,
  RunSummary,
} from '../domain/types.js';

/**
 * Local zod 4 response schemas (P1): only the fields mcp/ reads. Unknown keys are
 * stripped. Each is typed against the domain type, so drift fails the typecheck.
 * The shared contracts package is deliberately not imported (it is zod 3; mcp/ is zod 4).
 */
export const AgentSchema: z.ZodType<Agent> = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});

export const RepoSchema: z.ZodType<Repo> = z.object({
  id: z.string(),
  full_name: z.string(),
});

export const PrMetaSchema: z.ZodType<PrMeta> = z.object({
  id: z.string().nullish().transform((v) => v ?? null),
  number: z.number().int(),
});

export const RunStartSchema: z.ZodType<RunStart> = z.object({
  runs: z.array(z.object({ run_id: z.string(), agent_id: z.string(), agent_name: z.string() })),
});

export const RunSummarySchema: z.ZodType<RunSummary> = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  // An unknown status fails the parse (bad_shape -> E9) instead of polling forever.
  status: z.enum(['running', 'done', 'failed', 'cancelled']).nullable(),
  error: z.string().nullable(),
});

export const ActiveRunSchema: z.ZodType<ActiveRun> = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
});

export const FindingSchema: z.ZodType<Finding> = z.object({
  id: z.string(),
  severity: z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  suggestion: z.string().nullish().transform((v) => v ?? null),
  confidence: z.number(),
  accepted_at: z.string().nullish().transform((v) => v ?? null),
  dismissed_at: z.string().nullish().transform((v) => v ?? null),
});

export const ReviewSchema: z.ZodType<Review> = z.object({
  id: z.string(),
  agent_id: z.string().nullable(),
  run_id: z.string().nullable(),
  agent_name: z.string().nullish().transform((v) => v ?? null),
  kind: z.string(),
  verdict: z.string().nullable(),
  summary: z.string().nullable(),
  score: z.number().nullable(),
  created_at: z.string(),
  findings: z.array(FindingSchema),
});

export const ConventionSchema: z.ZodType<Convention> = z.object({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_line_start: z.number().int().nullable(),
  evidence_line_end: z.number().int().nullable(),
  accepted: z.boolean(),
});

export const BlastRadiusSchema: z.ZodType<BlastMap> = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(
        z.object({
          name: z.string(),
          file: z.string(),
          line: z.number().int(),
          endpoints: z.array(z.string()),
          crons: z.array(z.string()),
        }),
      ),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  stats: z.object({
    symbols: z.number().int(),
    callers: z.number().int(),
    endpoints: z.number().int(),
    crons: z.number().int(),
  }),
  degraded: z.boolean(),
  reason: z.enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data']).nullable(),
  indexed_sha: z.string().nullable(),
});

/** Error envelope `{error:{code,message}}` (server/src/app.ts setErrorHandler). */
export const ErrorEnvelopeSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** `GET /pulls/:id` is only called for its side effect; any JSON object is fine. */
export const AnyObjectSchema = z.object({}).loose();
