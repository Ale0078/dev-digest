# 0001. devdigest_mcp: a thin, isolated, layered stdio bridge

## Status

Accepted

## Context

Milestone M4 lets Claude Code use DevDigest through an MCP server. Constraints found in the code:

- The API already exposes everything needed (`server/src/modules/reviews/routes.ts`,
  `server/src/modules/pulls/routes.ts`). The plan makes "no API changes" a hard constraint (D5).
- `@modelcontextprotocol/server` 2.4.0 needs zod 4, while the rest of the repo, including the `@devdigest/shared`
  contracts, is on zod 3 (`mcp/package.json:17-20`, root `INSIGHTS.md` entry of 2026-12-05).
- A review run is asynchronous: `POST /pulls/:id/review` returns run ids, and the review is stored by a background
  executor (`server/src/modules/reviews/run-executor.ts`).
- The repo has no workspace; packages share code only through path aliases.

## Decision

1. **Thin HTTP client, no API changes.** `mcp/` only calls existing routes through `HttpDevDigestApi`
   (`mcp/src/adapters/http-api.ts`). Rules the API already applies (for example "latest review per agent") are
   re-implemented locally in `mcp/src/domain/findings.ts` instead of adding a server query option.
2. **Separate npm package with its own zod 4 and local boundary schemas.** `mcp/` does not import
   `@devdigest/shared`, not even types: they would be typechecked against zod 4. The few API shapes it reads are
   declared in `mcp/src/adapters/schemas.ts` and `mcp/src/domain/types.ts`, and every response is `safeParse`d.
   `mcp/test/surface.test.ts:92-94` enforces the isolation.
3. **Blocking `run_agent_on_pr` that polls runs, then reads reviews by `run_id`.** The use case polls
   `GET /pulls/:id/runs` until the run is `done`, then picks the review with that `run_id` from
   `GET /pulls/:id/reviews` (`mcp/src/application/run-agent-on-pr.ts:79-108`). This is correct because the server
   inserts the review before marking the run `done` (`run-executor.ts:302-328`). Timeout or abort end the wait only;
   the result tells the model to call `get_findings` (messages E10/E11).
4. **Onion layers inside `mcp/`.** tools, then application, then ports, then domain, plus `adapters/http-api.ts`
   that implements the port and is wired only in the composition root (`mcp/src/server.ts`). Checked by
   `mcp/test/surface.test.ts:81-90`.

## Consequences

- No server change or migration is needed, and the server's tests stay unaffected.
- The "latest review per agent" rule now exists in a fourth place; a change to it, or to any field `mcp/` reads,
  must also update `mcp/`, and the typecheck cannot catch it (no shared types). Only `mcp/test/*` and
  `server/test/mcp-bridge.it.test.ts` do.
- Contract drift shows up at runtime as an "unexpected response" error (E9), not at compile time.
- Blocking calls hold an MCP request open for up to `DEVDIGEST_MCP_RUN_TIMEOUT_MS` (default 10 min); the abandoned
  run still costs an LLM call and its result is only reachable through `get_findings` or the UI.
- Polling adds load proportional to `1 / DEVDIGEST_MCP_POLL_MS`; there is no push channel used.
- Use cases and domain are testable without MCP or network (fake port, injected `sleep` and `now`).
