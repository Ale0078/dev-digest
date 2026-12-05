# mcp — devdigest_mcp

Local stdio MCP server for Claude Code: a thin bridge to the DevDigest API (HTTP only). Uses **npm**.

## Commands
- `npm run typecheck` · `npm run build` (emits `dist/`) · `npm test` (vitest, hermetic, no API/network)
- `npm start` = `node dist/index.js`. `.mcp.json` at the repo root runs the compiled file, never `npx`/`npm run`.

## Map
- `src/index.ts` — stdio entry; exits on stdin close and SIGINT/SIGTERM
- `src/server.ts` — composition root (`createServer`), the only place `HttpDevDigestApi` meets `DevDigestPort`
- `src/tools/` — MCP adapter (arguments, `structuredContent`, `isError`); `shared.ts` has the arg schemas and annotations
- `src/application/` — use cases (`run-agent-on-pr.ts` owns poll/deadline/abort/progress; `get-blast-radius.ts` reads `GET /pulls/:id/blast`)
- `src/ports.ts`, `src/domain/` — port and pure logic (`messages.ts` has every pinned E1–E12 text)
- `src/adapters/` — `http-api.ts` + local zod 4 response schemas
- `src/config.ts` — the only reader of `DEVDIGEST_*` env besides `index.ts`

## Conventions (non-default)
- Layers: tools -> application -> ports -> domain. `tools/` and `application/` never import `adapters/`;
  `application/` and `domain/` never import the MCP SDK (`test/surface.test.ts` and plan grep 7a enforce it).
- Every API JSON goes through a local zod schema with `safeParse`; a failure is an actionable `isError`.
- Failures are tool results (`isError` + forward-leading text), not thrown protocol errors.
- Read tools are annotated read-only/idempotent; only `run_agent_on_pr` writes. No `anthropic/alwaysLoad`.

## Gotchas
- **stdout is for JSON-RPC only.** No `console.log`/`console.info`/`process.stdout` in `src/`; log to stderr via `src/log.ts`.
- **zod 4 here, zod 3 everywhere else.** `@devdigest/shared` is NOT imported (no path alias): it would be typechecked
  against this package's zod 4. The API shapes are re-declared in `src/adapters/schemas.ts` (types in `src/domain/types.ts`).
- **Rebuild `dist/` after every edit**, or Claude Code runs stale code.
- `latestReviewPerAgent` in `src/domain/findings.ts` is the third implementation (fourth consumer) of the rule: server `pulls/status.ts`, client `findings-summary/helpers.ts`, mcp (smart-diff reuses the server copy); change them together.
- The E-messages are pinned by tests (and quoted in the plan); edit text and tests together.
- Install with `npm ci` in this directory only. No workspace; never relative-import another package.

## Do not touch
- `server/src/**` for MCP's sake: this package must work against the existing API (plan decision D5).
- Never read `process.env` outside `src/config.ts`/`src/index.ts`; the API base URL must not come from tool arguments.

## Read when
- Changing tools or messages -> `README.md` and `../specs/plans/m4-devdigest-mcp.md`.
- Writing tests -> `../TESTING.md`.
- Before starting work here -> read `INSIGHTS.md`; record non-obvious lessons with the `engineering-insights` skill.
