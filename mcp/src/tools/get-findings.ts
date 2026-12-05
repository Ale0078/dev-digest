import { z } from 'zod';
import { getFindings } from '../application/get-findings.js';
import type { Deps } from '../application/deps.js';
import { formatReviewsText } from '../domain/findings.js';
import { AgentArg, PrArg, READ_ANNOTATIONS, RepoArg, errorResult, structuredResult, type ToolDef } from './shared.js';
import { ReviewOutSchema } from './outputs.js';

export const getFindingsTool = {
  name: 'get_findings',
  config: {
    title: 'Get latest DevDigest review findings',
    description:
      'Return the latest completed review of a pull request (verdict, score and findings), one per agent, or only for `agent`. Read-only, with no LLM call. Use it after run_agent_on_pr timed out, or to read reviews made in the DevDigest UI.',
    inputSchema: z.object({
      repo: RepoArg,
      pr: PrArg,
      agent: AgentArg.optional().describe('Only this agent (name or id from list_agents). Default: every agent.'),
      min_severity: z
        .enum(['CRITICAL', 'WARNING', 'SUGGESTION'])
        .default('SUGGESTION')
        .describe('Hide findings below this severity. Default SUGGESTION = show all.'),
      limit: z.number().int().min(1).max(50).default(20).describe('Max findings per review (1-50, default 20).'),
      response_format: z
        .enum(['concise', 'detailed'])
        .default('concise')
        .describe('concise = short why per finding; detailed = full rationale, suggestion, confidence, status.'),
    }),
    outputSchema: z.object({
      repo: z.string(),
      pr: z.number().int(),
      reviews: z.array(ReviewOutSchema),
      running: z.array(z.string()).describe('Agents that are running on this PR right now.'),
      hint: z.string().optional(),
    }),
    annotations: READ_ANNOTATIONS,
  },
} satisfies ToolDef;

export const makeGetFindingsHandler =
  (d: Deps) =>
  async (
    args: {
      repo: string;
      pr: number;
      agent?: string | undefined;
      min_severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
      limit: number;
      response_format: 'concise' | 'detailed';
    },
    ctx: { mcpReq: { signal: AbortSignal } },
  ) => {
    const r = await getFindings(d, { ...args, signal: ctx.mcpReq.signal });
    if (!r.ok) return errorResult(r.error);
    return structuredResult(r.value, formatReviewsText(r.value.reviews, r.value.hint));
  };
