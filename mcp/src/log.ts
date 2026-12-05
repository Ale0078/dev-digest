/** stderr-only logger: stdout is reserved for JSON-RPC. Never pass secrets or bodies. */
export interface Logger {
  info(msg: string): void;
  error(msg: string): void;
}

export const log: Logger = {
  info: (msg) => process.stderr.write(`[devdigest_mcp] ${msg}\n`),
  error: (msg) => process.stderr.write(`[devdigest_mcp] ERROR ${msg}\n`),
};
