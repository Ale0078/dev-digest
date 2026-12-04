import { z } from 'zod';
import { listAgents } from '../application/list-agents.js';
import type { Deps } from '../application/deps.js';
import { formatAgentsText } from '../domain/agents.js';
import { noAgents } from '../domain/messages.js';
import { READ_ANNOTATIONS, errorResult, textResult, type ToolDef } from './shared.js';

export const listAgentsTool = {
  name: 'list_agents',
  config: {
    title: 'List DevDigest reviewer agents',
    description:
      'List the reviewer agents configured in DevDigest: name, id, model, and whether each is enabled. Read-only. Call this first to get a valid `agent` value for run_agent_on_pr or get_findings.',
    inputSchema: z.object({}),
    annotations: READ_ANNOTATIONS,
  },
} satisfies ToolDef;

export const makeListAgentsHandler = (d: Deps) => async (_args: Record<string, never>, ctx: { mcpReq: { signal: AbortSignal } }) => {
  const r = await listAgents(d, { signal: ctx.mcpReq.signal });
  if (!r.ok) return errorResult(r.error);
  if (r.value.length === 0) return textResult(noAgents);
  return textResult(formatAgentsText(r.value));
};
