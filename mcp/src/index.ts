import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './config.js';
import { log } from './log.js';
import { createServer } from './server.js';

/** Entry point: stdio MCP server. stdout carries JSON-RPC only; everything else goes to stderr. */
async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const server = createServer({ config });

  let closing = false;
  const shutdown = (code: number) => {
    if (closing) return;
    closing = true;
    // Exit even if close() hangs (e.g. a poll is mid-flight).
    const force = setTimeout(() => process.exit(code), 1_000);
    force.unref();
    server.close().finally(() => process.exit(code));
  };

  process.stdin.on('end', () => shutdown(0));
  process.stdin.on('close', () => shutdown(0));
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  await server.connect(new StdioServerTransport());
  log.info(`ready (api ${config.apiUrl})`);
}

main().catch((e: unknown) => {
  log.error(e instanceof Error ? e.message : 'fatal error');
  process.exit(1);
});
