import { z } from 'zod';
import { getBlastRadius } from '../application/get-blast-radius.js';
import type { Deps } from '../application/deps.js';
import { formatBlastText } from '../domain/blast.js';
import { BlastOutSchema } from './outputs.js';
import { PrArg, READ_ANNOTATIONS, RepoArg, errorResult, structuredResult, type ToolDef } from './shared.js';

export const getBlastRadiusTool = {
  name: 'get_blast_radius',
  config: {
    title: 'Get PR blast radius',
    description:
      'Return what a pull request can break: symbols declared in its changed files, their callers as file:line, and the HTTP endpoints and cron jobs those callers reach. Read-only and no LLM: it reads the repo index DevDigest built at clone time. Call it before reviewing or changing shared code.',
    inputSchema: z.object({ repo: RepoArg, pr: PrArg }),
    outputSchema: BlastOutSchema,
    annotations: READ_ANNOTATIONS,
  },
} satisfies ToolDef;

export const makeGetBlastRadiusHandler =
  (d: Deps) =>
  async (args: { repo: string; pr: number }, ctx: { mcpReq: { signal: AbortSignal } }) => {
    const r = await getBlastRadius(d, { ...args, signal: ctx.mcpReq.signal });
    if (!r.ok) return errorResult(r.error);
    return structuredResult(r.value, formatBlastText(r.value));
  };
