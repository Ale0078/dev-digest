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
