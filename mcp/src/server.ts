import { McpServer } from '@modelcontextprotocol/server';
import { HttpDevDigestApi } from './adapters/http-api.js';
import type { Deps } from './application/deps.js';
import type { Config } from './config.js';
import { SERVER_INSTRUCTIONS } from './instructions.js';
import { log as stderrLog, type Logger } from './log.js';
import type { DevDigestPort } from './ports.js';
import { getBlastRadiusTool, makeGetBlastRadiusHandler } from './tools/get-blast-radius.js';
import { getConventionsTool, makeGetConventionsHandler } from './tools/get-conventions.js';
import { getFindingsTool, makeGetFindingsHandler } from './tools/get-findings.js';
import { listAgentsTool, makeListAgentsHandler } from './tools/list-agents.js';
import { makeRunAgentOnPrHandler, runAgentOnPrTool } from './tools/run-agent-on-pr.js';

export const SERVER_NAME = 'devdigest_mcp';
export const SERVER_VERSION = '0.1.0';

export interface ServerDeps {
  config: Config;
  /** Defaults to the HTTP adapter; tests pass a fake. This is the only place the adapter meets the port. */
  port?: DevDigestPort;
  sleep?: Deps['sleep'];
  now?: () => number;
  log?: Logger;
}

/** Resolves after `ms`, or as soon as `signal` aborts. */
export const realSleep: Deps['sleep'] = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });

/** Composition root: config -> port -> use cases -> the five tools (fixed order). */
export function createServer(deps: ServerDeps): McpServer {
  const d: Deps = {
    port: deps.port ?? new HttpDevDigestApi(deps.config),
    config: deps.config,
    sleep: deps.sleep ?? realSleep,
    now: deps.now ?? Date.now,
    log: deps.log ?? stderrLog,
  };

  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: SERVER_INSTRUCTIONS });

  server.registerTool(listAgentsTool.name, listAgentsTool.config, makeListAgentsHandler(d));
  server.registerTool(runAgentOnPrTool.name, runAgentOnPrTool.config, makeRunAgentOnPrHandler(d));
  server.registerTool(getFindingsTool.name, getFindingsTool.config, makeGetFindingsHandler(d));
  server.registerTool(getConventionsTool.name, getConventionsTool.config, makeGetConventionsHandler(d));
  server.registerTool(getBlastRadiusTool.name, getBlastRadiusTool.config, makeGetBlastRadiusHandler(d));
  return server;
}
