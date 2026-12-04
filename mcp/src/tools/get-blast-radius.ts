import { z } from 'zod';
import { E13 } from '../domain/messages.js';
import { PrArg, READ_ANNOTATIONS, RepoArg, errorResult, type ToolDef } from './shared.js';

/** Stub: registered so the contract is stable; makes no HTTP calls (the homework implements it). */
export const getBlastRadiusTool = {
  name: 'get_blast_radius',
  config: {
    title: 'Blast radius (not implemented)',
    description:
      'Not available yet: always returns an error. When implemented, it will list the symbols a pull request changes and the code that depends on them. Do not call it until this description changes.',
    inputSchema: z.object({ repo: RepoArg, pr: PrArg }),
    annotations: READ_ANNOTATIONS,
  },
} satisfies ToolDef;

export const blastRadiusHandler = async () => errorResult(E13);
