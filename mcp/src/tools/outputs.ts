import { z } from 'zod';

/** outputSchema pieces; they must match `domain/findings.ts` `FindingOut`/`ReviewOut` exactly. */
export const FindingOutSchema = z.object({
  severity: z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  line: z.number().int(),
  end_line: z.number().int(),
  why: z.string().describe('Rationale cut to 160 characters.'),
  rationale: z.string().optional().describe('Full rationale (response_format=detailed only).'),
  suggestion: z.string().nullable().optional(),
  confidence: z.number().optional(),
  status: z.enum(['open', 'accepted', 'dismissed']).optional(),
});

export const ReviewOutSchema = z.object({
  agent: z.string().nullable(),
  run_id: z.string().nullable(),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  summary: z.string(),
  counts: z.object({ critical: z.number().int(), warning: z.number().int(), suggestion: z.number().int() }),
  findings: z.array(FindingOutSchema),
  omitted: z.number().int().describe('Findings that matched but are not shown (limit or size cap).'),
});

/** outputSchema for get_blast_radius; must match `domain/blast.ts` `BlastOut`. */
export const BlastOutSchema = z.object({
  repo: z.string(),
  pr: z.number().int(),
  summary: z.string(),
  stats: z.object({
    symbols: z.number().int(),
    callers: z.number().int(),
    endpoints: z.number().int(),
    crons: z.number().int(),
  }),
  degraded: z.boolean(),
  reason: z.enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data']).nullable(),
  indexed_sha: z.string().nullable().describe('Index commit the caller line numbers belong to.'),
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z
    .array(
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
    )
    .describe('Changed symbols that have callers, highest file rank first.'),
  omitted: z.number().int().describe('Symbols with callers that are not shown (size cap).'),
  hint: z.string().optional(),
});
