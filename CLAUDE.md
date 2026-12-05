# DevDigest

Local-first AI pull-request reviewer: import a PR → run agent review → grounded findings.
Starter template; roadmap milestones M1–M8 add features back (see `README.md#roadmap`).

## Stack
Node ≥22 · TypeScript 5.9 · Zod 3.25 · Postgres 16 + pgvector (Docker)
server: Fastify 5, Drizzle 0.45 · client: Next 15.5, React 19, TanStack Query 5, next-intl 3
tests: Vitest 2 · e2e: agent-browser (no LLM)

## Map
| Path | What | Pkg manager |
|---|---|---|
| `server/` | Fastify API :3001, DB, repo-intel indexer, review orchestration | pnpm |
| `client/` | Next.js studio :3000 | pnpm |
| `reviewer-core/` | pure review engine: diff → prompt → LLM → grounding | npm |
| `mcp/` | `devdigest_mcp`: local stdio MCP server for Claude Code (thin bridge to the API) | npm |
| `e2e/` | deterministic browser flows on seeded data | npm |
| `server/src/vendor/shared` | Zod contracts (`@devdigest/shared`) | — |
| `docs/agent-prompts/` | canonical reviewer-agent system prompts | — |
| `specs/` | cross-module feature specs | — |

## Commands
- Full stack: `./scripts/dev.sh` (`--no-seed` · `--no-client` · `--db-only`) — **applies migrations, see below**
- Postgres only: `docker compose up -d`
- Hermetic e2e (isolated throwaway DB): `./scripts/e2e.sh`
- MCP server: `cd mcp && npm ci && npm run build` (`.mcp.json` runs `mcp/dist/index.js`); tests `cd mcp && npm test`

## Gotchas (cross-module)
- NO workspace. Install per package, with that package's manager (pnpm vs npm — see Map).
- Cross-package code is shared only via tsconfig path aliases (`@devdigest/shared`,
  `@devdigest/reviewer-core`); never relative-import into another package.
- Zod contracts exist in TWO copies — `server/src/vendor/shared` and `client/src/vendor/shared` —
  and they are kept identical (`diff -r` must be empty). A contract change must be applied to both, then typecheck
  all packages.
- Before opening or merging a PR, ask the user to run `/pr-self-review` (the skill is user-invoked only; don't
  run it yourself). A PreToolUse hook (`.claude/settings.json`) blocks
  `gh pr create` / `gh pr merge` until it records PASS for the current diff. Never bypass it.

## Do not touch
- Never `git commit` or `git push` on your own initiative — not even small fixes, test updates, or
  INSIGHTS.md entries. Do it only when the user explicitly asks for that commit/push in the current request;
  otherwise leave changes uncommitted and tell the user what is ready to commit.
- Existing DB migrations are immutable, and applying migrations (`pnpm db:migrate`, `./scripts/dev.sh`
  in any mode) needs explicit user approval first. Full rules: `server/CLAUDE.md`.

## Insights (required)
- After the user's request and BEFORE any work or answer, you MUST read the `INSIGHTS.md` of the module the task
  touches or asks about, plus the root one (`engineering-insights` skill, phase 1).
- Before finishing the task, you MUST run phase 3 of `engineering-insights`: record only substantive lessons not
  already in the file; if there are none, write nothing. `INSIGHTS.md` files are append-only.
- Every module has its own `INSIGHTS.md`; the skill routes each lesson to the right one. Entries are drafts
  pending human review — strong hints, not absolute truth.

## Read when
- Need project architecture, structure, or the end-to-end review flow → read `README.md`.
- Before changing anything in a module → read that module's `CLAUDE.md` first
  (`server/`, `client/`, `reviewer-core/`, `mcp/`, `e2e/`); it routes you to its README, tests, specs, and insights.
- Change spans more than one module → read the `CLAUDE.md` of every module you touch.
- Cross-module feature or lesson → `specs/` and `INSIGHTS.md` in the repo root.
