import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { LLMProvider } from '@devdigest/shared';

export const DiffSummarySchema = z.object({
  summary: z.string().min(1),
  risk: z.enum(['low', 'medium', 'high']),
});

export interface DiffSummary {
  id: string;
  summary: string;
  risk: 'low' | 'medium' | 'high';
  model: string;
  tokens: number;
  createdAt: string;
}

export async function summarizeDiff(llm: LLMProvider, diff: string, model: string): Promise<DiffSummary> {
  if (diff.trim() === '') throw new Error('empty diff');
  const res = await llm.completeStructured({
    model,
    schema: DiffSummarySchema,
    schemaName: 'DiffSummary',
    messages: [
      { role: 'system', content: 'Summarize the pull request diff and rate its risk.' },
      { role: 'user', content: diff },
    ],
    temperature: 0,
  });
  return {
    id: randomUUID(),
    summary: res.data.summary.trim(),
    risk: res.data.risk,
    model: res.model,
    tokens: res.tokensIn + res.tokensOut,
    createdAt: new Date().toISOString(),
  };
}
