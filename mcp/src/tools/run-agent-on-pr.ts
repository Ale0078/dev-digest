import { z } from 'zod';
import { runAgentOnPr } from '../application/run-agent-on-pr.js';
import type { Deps } from '../application/deps.js';
import { formatReviewText } from '../domain/findings.js';
import { AgentArg, PrArg, RepoArg, WRITE_ANNOTATIONS, errorResult, structuredResult, type ToolDef } from './shared.js';
import { ReviewOutSchema } from './outputs.js';

export const runAgentOnPrTool = {
  name: 'run_agent_on_pr',
  config: {
    title: 'Run a DevDigest agent on a PR',
    description:
      'Run one DevDigest reviewer agent on an imported pull request, wait until it finishes (usually 1–5 minutes) and return its verdict and grounded findings. Each call starts a paid LLM run and stores a new review, so it is not idempotent. If a review already exists, use get_findings instead.',
    inputSchema: z.object({ repo: RepoArg, pr: PrArg, agent: AgentArg }),
    outputSchema: ReviewOutSchema.extend({
      repo: z.string(),
      pr: z.number().int(),
      hint: z.string().optional(),
    }),
    annotations: WRITE_ANNOTATIONS,
  },
} satisfies ToolDef;

/** Minimal slice of the SDK's handler context that this tool uses. */
export interface RunToolContext {
  mcpReq: {
    signal: AbortSignal;
    _meta?: { progressToken?: string | number } | undefined;
    notify: (n: { method: 'notifications/progress'; params: Record<string, unknown> }) => Promise<void>;
  };
}

export const makeRunAgentOnPrHandler =
  (d: Deps) => async (args: { repo: string; pr: number; agent: string }, ctx: RunToolContext) => {
    const token = ctx.mcpReq._meta?.progressToken;
    let last = 0;
    // C15: progress only when the client asked for it (it sent a progressToken).
    const onProgress =
      token === undefined
        ? undefined
        : async (p: { elapsedSec: number; message: string }) => {
            last = Math.max(p.elapsedSec, last + 1); // progress must strictly increase
            try {
              await ctx.mcpReq.notify({
                method: 'notifications/progress',
                params: { progressToken: token, progress: last, message: p.message },
              });
            } catch {
              // the client went away; the abort signal will end the wait
            }
          };
    const r = await runAgentOnPr(d, { ...args, signal: ctx.mcpReq.signal, onProgress });
    if (!r.ok) return errorResult(r.error);
    return structuredResult(r.value, formatReviewText(r.value) + (r.value.hint ? `\n\n${r.value.hint}` : ''));
  };
