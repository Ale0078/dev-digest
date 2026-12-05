# Insights — mcp

Non-obvious lessons for this module. Append-only, newest first inside each section.
Written via the `engineering-insights` skill — see `.claude/skills/engineering-insights/SKILL.md`.

## What Works
<!-- Approaches and solutions that worked here, verified in a session. -->

### 2026-12-05 · Turning a stub tool into a real one touches three test files together
**What:** Adding `outputSchema` to an existing tool (as `get_blast_radius` did) means updating the `surface.test.ts` outputSchema list, `FakePort` (a new method and fixture in `test/helpers/fake-port.ts`), and `tools.test.ts`/`inmemory.test.ts` in one change. `request(..., schema)` strips unknown keys, so the local zod 4 schema may omit server-only fields such as `limits`. **Why it matters:** If one of the three is missed, the surface test fails with an unclear list diff. **Where:** `mcp/test/surface.test.ts`, `mcp/test/helpers/fake-port.ts`, `mcp/src/adapters/http-api.ts` (`request`)

## What Doesn't Work
<!-- Dead ends and antipatterns: what was tried, why it failed, what to do instead. -->

### 2026-12-05 · Do not name forbidden strings in `src/` comments: the plan's greps and `surface.test.ts` are plain text matches
**What:** A comment mentioning the shared contracts package by its import name, `process.env` outside `config.ts`/`index.ts`, or an `adapters/` path in `domain/` or `ports.ts` fails the layer/hygiene greps (and `test/surface.test.ts`), although no code does it. **Why it matters:** Reword the comment ("the shared contracts package", "the HTTP adapter") instead of loosening the check. **Where:** `mcp/test/surface.test.ts`, `mcp/src/adapters/schemas.ts`


## Codebase Patterns
<!-- Conventions and architectural decisions the code alone does not make obvious. -->

## Tool & Library Notes
<!-- Dependency, tooling, and CI quirks. -->

### 2026-12-05 · MCP Inspector v2 CLI: one `--tool-arg` takes several pairs; `isError` makes it exit non-zero
**What:** `@modelcontextprotocol/inspector` 2.17.0 (v2 line; v1 is `@v1-latest`) works against this server.
- Command: `npx @modelcontextprotocol/inspector --cli node mcp/dist/index.js --method tools/call --tool-name get_findings --tool-arg repo=acme/payments-api pr=482 limit=3`.
- One `--tool-arg` flag takes several `key=value` pairs, and `pr=482` arrives as a number, so `PrArg` validation passes.
- Server env goes through `-e KEY=VALUE` placed before the command.
- A result with `isError: true` (e.g. the `get_blast_radius` stub) prints the result, then `{"error":{"code":"tool_is_error",…}}`, and exits non-zero. That is expected, not a broken server.
- The package declares `node ^22.23.4 || ^24.22.1 || >=26.12.1`. On Node 24.3 it only warns (EBADENGINE) and still runs.
- The `[devdigest_mcp] ready …` line is this server's stderr log, not stdout.

**Why it matters:** Use the CLI for a quick read-only smoke (`tools/list`, `list_agents`, `get_findings`) without Claude Code. Don't treat the non-zero exit on the stub as a failure. **Where:** `mcp/dist/index.js`, `mcp/src/log.ts`

### 2026-12-05 · `@modelcontextprotocol/server` 2.4.0: facts verified against the installed package
**What:** `registerTool(name, {title, description, inputSchema: z.object(...), outputSchema, annotations}, (args, ctx) => ...)`; `.default()` fields are applied before the handler and are not `required` in the JSON schema. `McpServer(info, { instructions })` takes instructions; they reach the client in the `initialize` result. Over stdio the server speaks the 2025-11-25 "legacy" handshake (`initialize`; older revisions like 2024-11-05 are echoed back); `server/discover` (2026-07-28) answers `-32601 Method not found`. The handler context is `ctx.mcpReq`: `signal` (abort), `_meta.progressToken`, and `notify({method:'notifications/progress', params:{progressToken, progress, message}})`. Invalid arguments come back as a normal result `{isError:true, content:[{text:'Input validation error: Invalid arguments for tool <name>: <field>: ...'}]}`, not a JSON-RPC error. `InMemoryTransport.createLinkedPair()` is exported by both `@modelcontextprotocol/server` and `/client`; `Client.getInstructions()` and `getNegotiatedProtocolVersion()` expose the handshake. The stdio transport is `@modelcontextprotocol/server/stdio`. **Why it matters:** The v2 README is a stub, so these shapes only show up in the `.d.mts` (`dist/mcp-*.d.mts`, `BaseContext`/`ServerContext`). Whether Claude Code itself negotiates 2025-11-25 or 2026-07-28 is not verified. `npm audit --omit=dev` is clean; `npm audit` flags only the dev-only vitest 2 chain (esbuild, tinypool). **Where:** `mcp/src/server.ts`, `mcp/src/tools/run-agent-on-pr.ts`, `mcp/test/inmemory.test.ts`


## Recurring Errors & Fixes
<!-- Exact error text → root cause → fix. -->

## Session Notes
<!-- Dated summaries — only for sessions that produced at least one insight above. -->

## Open Questions
<!-- Unresolved or unverified — not yet safe to act on. -->
