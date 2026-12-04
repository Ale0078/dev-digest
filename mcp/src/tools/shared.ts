import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/server';
import { z } from 'zod';

/** Tool arguments shared by several tools. Every argument is described for the model. */
export const RepoArg = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/, 'expected "owner/name"')
  .describe('Repository as "owner/name" as added in DevDigest, e.g. acme/payments-api (case-insensitive).');

export const PrArg = z.number().int().positive().describe('Pull request number, e.g. 482.');

export const AgentArg = z
  .string()
  .min(1)
  .max(200)
  .describe('Agent name or id, as listed by list_agents.');

/** One shape for every tool definition; each tool file uses `satisfies ToolDef` so its literal types survive for `registerTool`. */
export interface ToolDef {
  name: string;
  config: {
    title: string;
    description: string;
    inputSchema: z.ZodType;
    outputSchema?: z.ZodType;
    annotations: ToolAnnotations;
  };
}

/** C10: read tools. */
export const READ_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

/** C10: the one write tool (starts a paid LLM run, stores a new review). */
export const WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};

/** C9: a tool execution failure: forward-leading text, `isError`, no structuredContent. */
export const errorResult = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text }],
});

export const textResult = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
});

/** C14: structuredContent plus a text mirror for clients that read only `content`. */
export const structuredResult = (structured: object, text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
  structuredContent: structured as Record<string, unknown>,
});
