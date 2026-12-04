import { z } from 'zod';

const Env = z.object({
  DEVDIGEST_API_URL: z.string().url().default('http://127.0.0.1:3001'),
  DEVDIGEST_MCP_RUN_TIMEOUT_MS: z.coerce.number().int().min(10_000).default(600_000),
  DEVDIGEST_MCP_POLL_MS: z.coerce.number().int().min(500).default(3_000),
  DEVDIGEST_MCP_HTTP_TIMEOUT_MS: z.coerce.number().int().min(1_000).default(30_000),
});

export interface Config {
  apiUrl: string;
  runTimeoutMs: number;
  pollMs: number;
  httpTimeoutMs: number;
}

/**
 * The only reader of environment values (index.ts passes `process.env`). The API
 * base URL comes from here and never from tool arguments (no SSRF).
 */
export function loadConfig(env: Record<string, string | undefined>): Config {
  // An empty string (e.g. `${VAR:-}` expansion) counts as unset.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = Env.parse(cleaned);
  return {
    apiUrl: parsed.DEVDIGEST_API_URL.replace(/\/+$/, ''),
    runTimeoutMs: parsed.DEVDIGEST_MCP_RUN_TIMEOUT_MS,
    pollMs: parsed.DEVDIGEST_MCP_POLL_MS,
    httpTimeoutMs: parsed.DEVDIGEST_MCP_HTTP_TIMEOUT_MS,
  };
}
