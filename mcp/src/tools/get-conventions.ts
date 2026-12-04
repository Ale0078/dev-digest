import { z } from 'zod';
import { getConventions } from '../application/get-conventions.js';
import type { Deps } from '../application/deps.js';
import { READ_ANNOTATIONS, RepoArg, errorResult, textResult, type ToolDef } from './shared.js';

export const getConventionsTool = {
  name: 'get_conventions',
  config: {
    title: 'Get repo conventions',
    description:
      'Return the coding conventions DevDigest extracted for a repository (accepted rules by default), each with its evidence file and lines. Read-only; it never runs extraction. Call it before writing or reviewing code in that repo.',
    inputSchema: z.object({
      repo: RepoArg,
      include_pending: z.boolean().default(false).describe('Also list rules not yet accepted (marked [pending]).'),
    }),
    annotations: READ_ANNOTATIONS,
  },
} satisfies ToolDef;

export const makeGetConventionsHandler =
  (d: Deps) =>
  async (args: { repo: string; include_pending: boolean }, ctx: { mcpReq: { signal: AbortSignal } }) => {
    const r = await getConventions(d, { ...args, signal: ctx.mcpReq.signal });
    return r.ok ? textResult(r.value) : errorResult(r.error);
  };
