## Implementation Plan — M7 Multi-Agent Review (SPEC-04)

**Goal:** Build SPEC-04 as written. The user picks a set of agents, sees estimates from past runs, and starts them as one multi-run, which is a group id on ordinary `agent_runs`. The agents run in parallel. A results page shows Columns and Tabs, lane status from polling, the shared run trace drawer, and a client-side "Where agents disagree" grouping.

**Requirements source:** `specs/SPEC-04-multi-agent-review.md` (draft; the user approved planning) · **Suggested plan file:** `specs/plans/m7-multi-agent-review.md`
**Execution mode:** multi-agent (chosen by the user; at most 3 parallel streams)
**Modules touched:** server | client | shared-contracts. `mcp/`, `reviewer-core/` and `agent-runner/` stay unchanged.
**Context read:** `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`, `INSIGHTS.md`, `server/INSIGHTS.md`, `client/INSIGHTS.md`, `TESTING.md`, `.claude/skills/pr-self-review/references/routing.md`, `.claude/skills/README.md`, SPEC-04, mockups 01–05, and the code cited below.

### Clarifying questions (non-blocking; the plan below uses these defaults)
1. **Cost format — RESOLVED by the user (2026-12-18): use the existing shared `formatCost` unchanged** (`client/src/lib/format.ts`). Sub-dollar costs therefore render with 4 decimals (`$0.0600`, total `$0.2000`), not the mockup's `$0.06`/`$0.20`. Do NOT add `formatCost` or any other cost formatter.
2. **Finding card reuse across routes.** The results page needs the PR page's `FindingCard` (AC-31), which lives in the PR route's private `_components`. **Default:** move `FindingCard` and `EvalCaseFromFindingDialog` to `client/src/components/finding-card/`. It is the same mechanical move the spec already requires for the drawer (frontend-ui-architecture "promote on the second consumer"; client INSIGHTS 2026-11-28 says never import `FindingCard` from `src/app`). **Simpler alternative if you prefer:** import it straight from the PR route's `_components`. That is about 4 fewer file moves, but the architecture-reviewer will likely flag it.
3. **Parallel execution for old `all:true` launches.** **Default:** one code path. `executeRuns` uses `Promise.allSettled` for every launch, so "Run all" from old clients also runs in parallel. Results and the response are the same, so NFR-13 holds, and existing tests are unchanged.
4. **EC-25 is factually wrong.** `agent_runs` has no agent-name column. `listRunsForPull` left-joins `agents` (`run.repo.ts:45-54`), so a deleted agent's lane gets `agent_name: null`. **Default:** show the label `runs.results.deletedAgent` ("Deleted agent") and sort those lanes last. No schema change.
5. **Routes.** **Default:** global routes. `/multi-agent` is Configure run (`?pr=<prId>`), and `/multi-agent/[id]` is the results page (`?trace=<runId>`). `activeKeyFor` already matches `/multi-agent` (`client/src/components/app-shell/helpers.ts:28`).

No requirement forces disproportionate complexity. AC-47's replay already exists in the server SSE route (`reviews/routes.ts:46-92`, replay-first). AC-17's error order only needs the checks sequenced. NFR-2 is one window-function query.

### Requirements
Spec IDs are used as R#. Every AC and NFR is in force; none is withdrawn.
- AC-1 menu lists enabled agents: checkbox, name, "~Ns"; no "Run all" — SPEC-04:81
- AC-2 preselect the last launched set (still-enabled), else all enabled; menu and Configure — :83
- AC-3 Clear unchecks all — :85
- AC-4 label "Run multi-agent review (N)" — :87
- AC-5 button disabled with 0 agents or no PR — :89
- AC-6 one request with `agentIds` only — :91
- AC-7 PR-page launch stays on the page; notice with an "Open multi-agent view" link — :93
- AC-8 "Configure agents…" opens Configure with this PR — :95
- AC-9 merged-PR warning in the menu — :97
- AC-10 estimated duration = mean of the last 10 done runs per agent — :99
- AC-11 estimated cost = mean of known costs among those runs — :101
- AC-12 unknown values show "—" — :103
- AC-13 Configure total: max duration, sum of costs, "parallel fan-out" — :105
- AC-14 server creates a multi-run and returns its id plus run ids before any run finishes — :107
- AC-15 all runs start at once — :109
- AC-16 one lane failing does not affect the others — :111
- AC-17 400 (empty or duplicate) → 404 (foreign agent or PR) → 422 (disabled), no run created — :113
- AC-18 start error shown next to the button; selection kept — :115
- AC-19 sidebar item, active on every multi-agent page — :117
- AC-20 "Pick a pull request first" empty state — :119
- AC-21 PR selector "#n · title"; cards show name, description and estimate — :121
- AC-22 Select all — :123
- AC-23 a Configure launch navigates to results — :125
- AC-24 results header — :127
- AC-25 running status in column header and tab — :129
- AC-26 a lane finishing updates without reload — :131
- AC-27 failed or cancelled lane shows status and error, no score — :133
- AC-28 Columns default: name-ordered columns, header, cards, footer — :135
- AC-29 "No findings." — :137
- AC-30 Tabs: tab per agent; summary card — :139
- AC-31 expanded finding is the PR FindingCard with its actions — :141
- AC-32 Learn disabled with hint "Coming with Memory" — :143
- AC-33 grouping: same file, inclusive overlap, chains merged — :145
- AC-34 "Where agents disagree" rows headed by file:range and the top-severity title — :147
- AC-35 flagged cell: agent, max severity, title — :149
- AC-36 did not flag / did not run / running cells; only agents in the run — :151
- AC-37 conflict rule — :153
- AC-38 "Show only conflicts" toggle, off by default — :155
- AC-39 empty-conflicts text — :157
- AC-40 lanes are ordinary reviews and runs (agent id, agent name, run id) — :159
- AC-41 results address reloads the same multi-run — :161
- AC-42 404 for an unknown or foreign multi-run id — :163
- AC-43 "Multi-agent run not found" plus a link — :165
- AC-44 View trace opens the drawer for that run — :167
- AC-45 a single shared drawer implementation — :169
- AC-46 the drawer shows every section — :171
- AC-47 a running lane opens on Live log with replay — :173
- AC-48 completion marks the drawer completed and loads the trace — :175
- AC-49 "No trace available yet." — :177
- AC-50 `?trace=<runId>` in the results address — :179
- NFR-1 all lanes start before the first finishes — :217
- NFR-2 one estimate query, ≤10 runs per agent — :219
- NFR-3 poll every ≤3 s while a lane runs — :221
- NFR-4 no LLM calls for estimates or reads — :223
- NFR-5 the same LLM calls as N single runs — :225
- NFR-6 workspace checks, 404 — :227
- NFR-7 stop polling when all lanes are final — :229
- NFR-8 text labels in addition to colour — :231
- NFR-9 keyboard operable (manual) — :233
- NFR-10 next-intl strings and the shared cost formatter — :235
- NFR-11 grouping is a pure function, no contract — :237
- NFR-12 both vendor/shared copies identical — :239
- NFR-13 `agentId`/`all` behaviour unchanged; MCP bridge passes — :241

### Decisions taken
- Execution mode → multi-agent. Waves: WS0 → (WS1 ∥ WS2) → WS3 (user).
- Migration → generated in WS0. Applying it is a **user gate** (user).
- `agent-runner/`, `mcp/` and `reviewer-core/` stay untouched; MCP is checked through the bridge test (user).
- Q1–Q5 → defaults applied as stated above, pending the user's answers.
- `POST /pulls/:id/review` keeps its manual `RunRequest.parse(req.body ?? {})` (`reviews/routes.ts:26,32`). This is legacy, kept so empty bodies (MCP/NFR-13) still work. Moving it to `schema.body` is left out to avoid risk. A malformed `agentIds` (non-array, non-uuid) gets 422 from the global ZodError handler (`app.ts:157-170`). Empty and duplicate lists are checked in the service and get 400.
- When the body has `agentIds`, the multi-run path wins over `agentId` and `all`.
- Estimates are served from the agents module (`GET /agents/run-estimates`), because they are per agent.
- The menu's popover is custom. `@devdigest/ui` `Dropdown` closes on every item click (`vendor/ui/kit/Dropdown.tsx:12-15`), so it cannot hold checkboxes.
- The sidebar label is hard-coded in `vendor/ui/nav.ts`, as every existing item is (`Sidebar` renders `NAV` labels, not `shell.nav.*`). `shell.nav.multi-agent` stays unused, as before.
- Spec OQ-1, OQ-2, OQ-3, OQ-5 and OQ-6 are applied as assumed. OQ-4 means no auto-refresh of a missing trace.

### Constraints
- C1 Onion rules. Routes are thin: zod params/response schemas, `getContext`, one service call. Drizzle only in `repository*.ts`. New service code does not import drizzle, fastify or `db/*`. Source: `onion-architecture` skill. Legacy: `ReviewService`/`AgentsService` take `Container` and `run-executor.ts` imports `db/schema`; leave as is.
- C2 Errors are thrown, never built in routes. 400 uses `new AppError('invalid_run_request', msg, 400)`, as `resolveTargets` does; 404 uses `NotFoundError`; 422 uses `ValidationError`. Source: `server/src/platform/errors.ts:7-29`, `server/src/modules/reviews/service.ts:56`.
- C3 New routes declare `params: IdParams` and a `response` schema. Source: `server/CLAUDE.md:22`, onion "routes.ts". `IdParams` is uuid-only (`_shared/schemas.ts:11`), so a malformed id gets 422 and a random uuid gets 404.
- C4 Contracts change in both `vendor/shared` copies, byte-identical. Source: root `CLAUDE.md` Gotchas; `server/test/eval-contracts-mirror.test.ts`.
- C5 Existing migrations are immutable. Make the schema edit, then run `pnpm db:generate` for a NEW file. Never run `pnpm db:migrate` or `./scripts/dev.sh`. Source: `server/CLAUDE.md:36-41`.
- C6 A DB test must be named `*.it.test.ts`. Source: `server/CLAUDE.md:29`.
- C7 Do not reorder `runOneAgent`: insertReview/insertFindings come before `completeAgentRun('done')`, and the trace is saved last. Source: server INSIGHTS "A review is fully readable once its run is done".
- C8 Integration tests that read after completion use `waitForPrRuns`, which waits for traces. Source: server INSIGHTS "Fixed: run-skills.it.test.ts flake"; `server/test/helpers/runs.ts:17-48`.
- C9 Seeded agents are `openrouter`. Tests insert their own `openai` agents and override `llm.openai`. Source: root INSIGHTS 2026-12-05 "M4 mcp/ …".
- C10 Client data goes only through `src/lib/hooks/*` → `src/lib/api.ts`; no `fetch` in components. Source: `client/CLAUDE.md:18`.
- C11 Every new UI string goes in `client/messages/en/runs.json`; costs go through `lib/format.ts`. Source: `client/CLAUDE.md:20`, NFR-10.
- C12 `src/vendor/**` is off limits except `vendor/ui/nav.ts`. Source: `client/CLAUDE.md:30`.
- C13 The client imports **types only** from `@devdigest/shared`, never runtime values. Source: client INSIGHTS "next build: Module not found … runtime import".
- C14 Tests use `fireEvent` and `vi.mock` of hooks; no MSW or userEvent. Source: client INSIGHTS 2026-11-27.
- C15 Use `render(ui, { wrapper })` when a test rerenders. Source: client INSIGHTS 2026-11-26.
- C16 `Toggle` and `Textarea` drop `aria-*`. Wrap them in `<div role="group" aria-label>`. Source: client INSIGHTS 2026-11-27.
- C17 When a shared component gains a namespace, extend its existing tests' provider messages. Source: client INSIGHTS 2026-11-28.
- C18 `vitest run` with a bracket path finds nothing; filter by file name. Source: client INSIGHTS 2026-12-05.
- C19 Do not touch `agent-runner/`, `mcp/`, `reviewer-core/`, `.claude/**`, or the "latest review per agent" copies. Source: brief; SPEC-04 Non-goals :37-39; root INSIGHTS latestReviewPerAgent entries.
- C20 No commit or push; pnpm in server and client; no cross-package relative imports. Source: root `CLAUDE.md`.
- C21 FK columns get an explicit index; specify `ON DELETE`. Source: `postgresql-table-design` "FK indexes".
- C22 Each stream edits only the files it owns and lists the others as foreign. Source: `implementer.md` Stream mode (per brief).

### Reuse
- `server/src/db/schema/runs.ts:58-67` — `multiAgentRuns` stub. Its shape is unchanged; it now gets one row per multi-run.
- `server/src/modules/reviews/service.ts:103-138` `runReview` — extract the shared "create runs, then fire the executor" part.
- `server/src/modules/reviews/run-executor.ts:128-155` — sequential loop → `Promise.allSettled`. The per-job try/catch body stays as is. `RunLogger.forRun` is per run, so it is safe in parallel (`platform/run-logger.ts:45-47`).
- `server/src/modules/reviews/repository/run.repo.ts:117-140` `createAgentRun` and `:40-69` `listRunsForPull` (RunSummary already has status, error, duration, cost and score).
- `server/src/adapters/mocks.ts:60-112` `MockLLMProvider` — wrap it in a test-local holding or failing provider.
- `server/test/reviews.it.test.ts:62-124` — `setupRepoAndPr` and the `appWith` pattern.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.tsx:36-107` — `running` prop, replay via `useRunEvents`, `drawer.noTrace`. It is self-contained: it imports only `@/lib/hooks/*`, `@devdigest/ui` and its own files.
- `client/src/lib/hooks/reviews.ts:41-58` (`usePrRuns`, `usePrReviews`), `:129-142` (`useRunReview`), `:145-170` (`useFindingAction`), `:177` (`useRunEvents`); `client/src/lib/hooks/trace.ts` (`useRunTrace`, `retry:false`, so a 404 gives AC-49).
- `FindingCard` (`…/FindingCard/FindingCard.tsx:28-47`) and `EvalCaseFromFindingDialog/helpers` (`evalOwnerOf`, `isDecided`).
- `client/src/lib/format.ts:7-10`; `client/src/components/app-shell/helpers.ts:28`; `client/src/vendor/ui/nav.ts` (`NAV`).
- `@devdigest/ui`: `CircularScore`, `SeverityBadge`, `Tabs`, `Toggle`, `Checkbox`, `SelectInput`/`SearchableSelect`, `EmptyState`, `Button`, `Drawer`.
- `client/messages/en/runs.json` — `column.*`, `conflicts.*`, `tabs.noSummary`, `drawer.*`, `trace.*`, `viewTrace` already exist.

### Exact contract shapes (WS0 writes these; WS1, WS2 and WS3 code against them)
```ts
// contracts/platform.ts (both copies)
export const RunRequest = z.object({
  agentIds: z.array(z.string().uuid()).optional(),   // SPEC-04: chosen set → one multi-run (empty/duplicate → 400 in service)
  agentId: z.string().optional(),
  all: z.boolean().optional(),
});
// contracts/review-api.ts (both copies)
export const ReviewRunResponse = z.object({
  pr_id: z.string(), runs: z.array(ReviewRunTarget), reviews: z.array(ReviewRecord),
  multi_run_id: z.string().optional(),               // set only for agentIds requests
});
export const MultiRunDetail = z.object({ id: z.string(), pr_id: z.string(), created_at: z.string(), run_ids: z.array(z.string()) });
export type MultiRunDetail = z.infer<typeof MultiRunDetail>;
export const AgentRunEstimate = z.object({ agent_id: z.string(), duration_ms: z.number().nullable(), cost_usd: z.number().nullable() });
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;
```
Routes:
- `GET /multi-agent-runs/:id` → `MultiRunDetail`. `run_ids` = the ids of `agent_runs` with that `multi_agent_run_id`.
- `GET /agents/run-estimates` → `AgentRunEstimate[]`, one entry per agent of the workspace, with nulls when there is no data.

### Exact client API (WS2 writes; WS3 consumes)
```ts
// client/src/lib/format.ts (added)
// (no new cost formatter — use existing formatCost from client/src/lib/format.ts)
formatDuration(ms?: number|null): string       // null→"—"; `${(ms/1000).toFixed(1)}s`
// client/src/lib/multi-run.ts
LAST_AGENT_SET_KEY = "devdigest.multiRun.lastAgentIds"
readLastAgentSet(): string[] | null            // SSR-safe; invalid JSON/non-string[] → null
saveLastAgentSet(ids: string[]): void
preselectAgentIds(enabledIds: string[], stored: string[] | null): string[]  // stored ∩ enabled, else all enabled
fanOutTotal(items: {duration_ms: number|null; cost_usd: number|null}[]): {durationMs: number|null; costUsd: number|null} // max known / sum known
multiRunHref(id) => `/multi-agent/${id}` ; configureRunHref(prId?) => `/multi-agent` + `?pr=` when given
// client/src/lib/hooks/multi-run.ts
MULTI_RUN_POLL_MS = 3000
useAgentRunEstimates()                // ["agent-run-estimates"] GET /agents/run-estimates
useMultiRun(id)                       // ["multi-run", id] GET /multi-agent-runs/:id, retry:false
useMultiRunLanes(prId, runIds) → { lanes: RunSummary[] /*sorted by agent_name, nulls last*/, reviews: ReviewRecord[] /*run_id ∈ runIds*/, anyRunning: boolean, isLoading: boolean }
   // own observer on ["pr-runs", prId], refetchInterval: a lane in runIds is 'running' ? 3000 : false;
   // usePrReviews(prId); effect on the set of finished lane ids → invalidate ["reviews", prId]
// client/src/lib/hooks/reviews.ts: RunReviewInput gains agentIds?: string[] (sent as {agentIds}); onSuccess also invalidates ["pr-runs", prId]
// Shared UI after the moves:
//   import { RunTraceDrawer } from "@/components/run-trace";  props unchanged (runId, agentName, prNumber, findings, running, onClose)
//   import { FindingCard } from "@/components/finding-card/FindingCard";  new optional prop extraActions?: React.ReactNode (rendered at the end of the actions row)
//   import { evalOwnerOf } from "@/components/finding-card/EvalCaseFromFindingDialog/helpers";
```

### i18n (WS0 writes all keys; nobody else edits i18n JSON)
`client/messages/en/runs.json`:
- Replace `page` with:
  - `title`: "Multi-Agent Review"
  - `subtitle`: "{count, plural, one {# selected agent} other {# selected agents}} · parallel"
  - `selectPr`: "Select a pull request…"
  - `prItem`: "#{number} · {title}"
  - `view` {`columns`: "Columns", `tabs`: "Tabs"}
  - `running`: "Running…"
  - `meta`: "{count, plural, one {# agent} other {# agents}} · fan-out via worktrees · {duration} total · {cost}"
  - `noAgents` unchanged
  - `crumb` unchanged
  - Remove `runAll` and `noRun`.
- Add `picker`:
  - `heading`: "Pick agents to run"
  - `clear`: "Clear"
  - `run`: "Run multi-agent review ({count})"
  - `estimate`: "~{seconds}s"
  - `noEnabled`: "No enabled agents"
  - `started`: "Multi-agent review started."
  - `openView`: "Open multi-agent view"
- Add `configure`:
  - `crumb`: "Configure run"
  - `title`: "Run a Multi-Agent Review"
  - `intro`: "Pick a pull request and choose which agents to fan out — they run in parallel and you compare their findings side by side."
  - `stepPr`: "Pull request"
  - `stepAgents`: "Agents to run"
  - `selectAll`: "Select all"
  - `pickPrTitle`: "Pick a pull request first"
  - `pickPrBody`: "Choose which PR to review above, then select the agents to run on it."
  - `estimate`: "{duration} · {cost}"
  - `total`: "≈ {duration} · {cost} · parallel fan-out"
- Add `results`:
  - `configureRun`: "Configure run"
  - `notFound`: "Multi-agent run not found"
  - `notFoundCta`: "Configure a new run"
  - `deletedAgent`: "Deleted agent"
  - `laneMeta`: "{duration} · {cost}"
  - `status` {`running`, `done`, `failed`, `cancelled`} (lowercase words)
  - `learn`: "Learn"
  - `learnHint`: "Coming with Memory"
- Extend `conflicts` with `didNotRun`: "did not run" and `running`: "running".

`client/messages/en/prReview.json`: remove `runReview.runAll`. The menu reuses `runReview.runReview`, `runReview.running`, `runReview.configureAgents` and `runReview.mergedWarning`/`runReview.mergedTooltip`.

### Steps
| # | Module | Files (create / modify) | Change | Skills to apply | Review lenses | Constraints | Tests (add / update) | Covers |
|---|---|---|---|---|---|---|---|---|
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/platform.ts`, `review-api.ts` · M `client/src/vendor/shared/contracts/platform.ts`, `review-api.ts` | Shapes exactly as above; copy the server files byte-for-byte to the client | zod | typescript-expert | C4, C13 | existing `server/test/eval-contracts-mirror.test.ts` | AC-14, NFR-12, Interfaces |
| 2 | server/db | M `server/src/db/schema/runs.ts` · A `server/src/db/migrations/0016_*.sql`, `meta/0016_snapshot.json` · M `meta/_journal.json` (all generated) | `agentRuns.multiAgentRunId: uuid('multi_agent_run_id').references(() => multiAgentRuns.id, { onDelete: 'set null' })` + table index `agent_runs_multi_agent_run_id_idx`; then `cd server && pnpm db:generate`. Expected SQL: `ALTER TABLE "agent_runs" ADD COLUMN "multi_agent_run_id" uuid;` + FK `… ON DELETE set null` + `CREATE INDEX "agent_runs_multi_agent_run_id_idx" … ("multi_agent_run_id")`. Nothing else may appear in the SQL. | drizzle-orm-patterns, postgresql-table-design, onion-architecture | security | C5, C21 | — (covered by step 8 it-tests) | AC-14, AC-40, Interfaces |
| 3 | client i18n | M `client/messages/en/runs.json`, `client/messages/en/prReview.json` | Keys exactly as listed above | — (i18n JSON excluded by routing) | — | C11 | — | NFR-10 |
| 4 | server | M `server/src/modules/reviews/repository/run.repo.ts`, `server/src/modules/reviews/repository.ts` | `createAgentRun` takes `multiAgentRunId?: string \| null`. New `createMultiAgentRun(db, {workspaceId, prId}) → id`. New `getMultiAgentRun(db, workspaceId, id) → MultiRunDetail \| undefined`: select the row where id and workspace match, then `agent_runs.id` where `multi_agent_run_id = id`, ordered by `ranAt`; map `ranAt` to ISO `created_at`. Add the passthroughs on `ReviewRepository`. | onion-architecture, drizzle-orm-patterns | security | C1 | step 8 | AC-14, AC-41, AC-42, NFR-6 |
| 5 | server | M `server/src/modules/reviews/run-executor.ts` | Replace the `for … await` (l.128-155) with `await Promise.allSettled(jobs.map(async ({agent, runId}) => { …unchanged body… }))`. Pre-work (diff, intent, `failAll`) is unchanged. | onion-architecture | security | C7 | step 8 (NFR-1) | AC-15, AC-16, NFR-1, NFR-5 |
| 6 | server | M `server/src/modules/reviews/service.ts`, `server/src/modules/reviews/routes.ts` | Service: `runMultiReview(ws, prId, agentIds, logger)` runs checks in order: empty or duplicate → `AppError(…,400)`; `getPull` → `NotFoundError`; each `agents.getById` → `NotFoundError`; any `!enabled` → `ValidationError` (422). Only then `createMultiAgentRun`, then the shared private `startRuns(ws, pull, repo, targets, multiAgentRunId \| null, logger)`, which `runReview` also uses. Return `{runs, reviews: [], multi_run_id}`. Add `getMultiRun(ws, id)` → `NotFoundError('Multi-agent run not found')`. Routes: if `body.agentIds !== undefined` call `runMultiReview`, else the old path unchanged; return `{pr_id, runs, reviews, multi_run_id}`. Add `GET /multi-agent-runs/:id` with `{params: IdParams, response: {200: MultiRunDetail}}`. | onion-architecture, fastify-best-practices, security | typescript-expert | C1, C2, C3, C19 | step 8 | AC-6, AC-14, AC-17, AC-40, AC-42, NFR-6, NFR-13 |
| 7 | server | M `server/src/modules/agents/repository.ts`, `service.ts`, `routes.ts` | `AgentsRepository.runEstimates(ws)`: **one** query that left-joins `agents` (workspace-scoped) to a subquery `row_number() over (partition by agent_id order by ran_at desc)` over `agent_runs` where `workspace_id = ws and status = 'done'`, with rn ≤ 10. Group by agent; `avg(duration_ms)::float8` and `avg(cost_usd)::float8` (avg skips nulls, which gives AC-11). `AgentsService.runEstimates` maps rows to `AgentRunEstimate[]`. Route `GET /agents/run-estimates` with `response: {200: z.array(AgentRunEstimate)}`, registered as a static path (Fastify gives it precedence over `/agents/:id`). | onion-architecture, drizzle-orm-patterns, fastify-best-practices, zod, security | typescript-expert | C1, C3 | step 8 | AC-10, AC-11, NFR-2, NFR-4 |
| 8 | server tests | A `server/test/multi-agent-review.it.test.ts` | Copy `setupRepoAndPr`/`appWith`. Insert 3 `openai` agents with models `m-a`, `m-b`, `m-c`. Test-local `HoldingLLM implements LLMProvider`: wraps `MockLLMProvider('openai',{structured: REVIEW_FIXTURE})`, counts `completeStructured` calls, awaits a gate, throws when `req.model==='m-fail'`. Cases: (a) AC-14/15/NFR-1: POST `{agentIds:[A,B,C]}` returns `multi_run_id` + 3 runs; poll until `pending===3` before release; all rows share the id. (b) AC-16: B uses `m-fail`; A and C done with findings, B failed. (c) AC-17: `[]`→400, `[A,A]`→400, foreign agent→404, foreign PR→404, disabled→422; `agent_runs` count unchanged each time. (d) AC-40: `/pulls/:id/runs` and `/reviews` contain each lane with agent_id, agent_name, run_id. (e) AC-41/42/NFR-6: GET returns ids; foreign id → 404; random uuid → 404. (f) AC-10/11: 12 done + 2 failed rows (explicit `ranAt`), 2 null costs among the newest 10 → exact means. (g) NFR-4: LLM call count unchanged after the estimate and read requests. (h) NFR-5: a 3-agent multi-run's calls = 3 × a single `{agentId}` run's calls. Use `waitForPrRuns` before asserting stored rows. | — (it-tests match no routed skill; follow `TESTING.md` + server INSIGHTS) | — | C6, C8, C9 | add this file; `reviews.it.test.ts` unchanged | AC-10, AC-11, AC-14–17, AC-40, AC-42, NFR-1, NFR-4–6 |
| 9 | client lib | M `client/src/lib/format.ts` · A `client/src/lib/format.test.ts` · A `client/src/lib/multi-run.ts`, `client/src/lib/multi-run.test.ts` | API exactly as above. `readLastAgentSet` treats storage as untrusted: try/catch around `JSON.parse`, keep only `string[]`, return null when `typeof window === 'undefined'`. | frontend-ui-architecture, security, unit-testing (discovery rule; routing table needs a row for `unit-testing`) | typescript-expert | C11, C13 | format: `formatDuration` only — "8.2s", "—" (formatCost is unchanged and already tested); multi-run: AC-2 cases, `fanOutTotal` 8.2/7.4/6.9/7.1 s and 0.06/0.05/0.04/0.05 → 8200 ms / 0.20 (rendered "$0.2000"); all-null → nulls; bad JSON → null | AC-2, AC-12, AC-13, AC-24, NFR-10 |
| 10 | client hooks | M `client/src/lib/hooks/reviews.ts` · A `client/src/lib/hooks/multi-run.ts`, `client/src/lib/hooks/multi-run.test.tsx` | API exactly as above | frontend-ui-architecture, react-best-practices, react-testing-library | security | C10, C13 | hook test with QueryClient and `vi.mock("@/lib/api")`: a running lane polls at 3000 ms; once every lane is final, no further `/runs` request within 10 s of fake time; `vi.useRealTimers()` in `afterEach` | AC-26, NFR-3, NFR-7 |
| 11 | client | Move `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/**` → `client/src/components/run-trace/**` (same inner layout; delete the old folder) · M `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` (import `@/components/run-trace`) | Move with plain `mv`, not `git mv`. Fix the tests' relative `messages/en/runs.json` paths. Change their `vi.mock` targets to `@/lib/hooks/trace` and `@/lib/hooks/reviews`. No behaviour change. | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C17, C18 | extend `RunTraceDrawer.test.tsx`: AC-46 (every section heading, both tabs, Copy raw output), AC-47 (`running` → Live log tab shows 5 replayed events then a 6th), AC-48 (stream ends → subtitle "completed", trace sections render), AC-49 (trace 404 → "No trace available yet.") | AC-45–49 |
| 12 | client | Move `…/_components/FindingCard/**` and `…/_components/EvalCaseFromFindingDialog/**` → `client/src/components/finding-card/{FindingCard,EvalCaseFromFindingDialog}/**` · M `…/_components/FindingsPanel/FindingsPanel.tsx`, `…/DiffTab/DiffTab.tsx`, `…/ReviewRunAccordion/ReviewRunAccordion.tsx` (imports only) | Add `extraActions?: React.ReactNode` to `FindingCard`, rendered last in `s.actions`. Nothing else changes. | frontend-ui-architecture, react-best-practices, react-testing-library | security | C17, C18 | `FindingCard.test.tsx`: renders `extraActions`; no "Reply to author"; fix moved tests' message paths | AC-31, AC-32 (enabler) |
| 13 | client PR page | M `…/_components/RunReviewDropdown/RunReviewDropdown.tsx`, `constants.ts`, `styles.ts`, `RunReviewDropdown.test.tsx` | Rewrite with its own popover: trigger `Button`, absolute panel, outside-mousedown close, Escape closes. Panel: merged warning row (AC-9); heading "Pick agents to run" + Clear; one `Checkbox` row per **enabled** agent with `picker.estimate` (seconds = `Math.round(ms/1000)`) or "—"; the run button `picker.run` (disabled at 0); "Configure agents…" → `router.push(configureRunHref(prId))`. Selection is `useState<string[] \| null>(null)`; the effective selection is derived as `selected ?? preselectAgentIds(enabledIds, readLastAgentSet())`. Run: `useRunReview().mutateAsync({prId, agentIds})`, then `saveLastAgentSet` and the existing `onRunStart`/`onRunsStarted`, then an inline notice (`picker.started` + `next/link` `picker.openView` → `multiRunHref(id)`). On error, `role="alert"` with `ApiError.message`; selection kept. | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C10, C11, C14 | rewrite the test: AC-1, 2, 3, 4, 5, 6 (body has only `agentIds`), 7 (no `router.push`, link href), 8, 9, 12, 18 | AC-1–9, AC-12, AC-18 |
| 14 | client shell | M `client/src/vendor/ui/nav.ts` · M `client/src/components/app-shell/Sidebar.test.tsx` | Add `{ section: "GLOBAL", items: [{ key: "multi-agent", label: "Multi-Agent Review", icon: "Users", href: "/multi-agent" }] }` to `NAV` | react-best-practices, react-testing-library (test file only) | — | C12 | Sidebar: link href `/multi-agent`; active style with `activeKey:"multi-agent"`; `activeKeyFor("/multi-agent/abc") === "multi-agent"` | AC-19 |
| 15 | client Configure | A `client/src/app/multi-agent/page.tsx` · A `client/src/app/multi-agent/_components/ConfigureRun/{ConfigureRun.tsx, styles.ts, ConfigureRun.test.tsx}` | Thin page in `AppShell` (crumb `page.crumb` › `configure.crumb`). The PR is read from `?pr=` and must be one of `usePulls(activeRepo.id)`, otherwise none. The selector shows `page.prItem`; choosing calls `router.replace`. No PR → `EmptyState` with `pickPrTitle`/`pickPrBody`. With a PR: one card per enabled agent (name, description as plain text, `configure.estimate` from `formatDuration`/`formatCost`, or "—" when both are unknown), Select all, the run button disabled with no PR or 0 agents, and the total `configure.total` via `fanOutTotal` over the checked agents. Success → `saveLastAgentSet` + `router.push(multiRunHref(id))`. Error → inline alert, selection kept. | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C10, C11, C13, C14 | AC-2, 4, 5, 13 (exact "≈ 8.2s · $0.20 · parallel fan-out"), 18, 20, 21, 22, 23 | AC-2, AC-4, AC-5, AC-12, AC-13, AC-18, AC-20–23 |
| 16 | client results helpers | A `client/src/app/multi-agent/[id]/helpers.ts`, `helpers.test.ts` · A `client/src/app/multi-agent/[id]/_components/Disagreements/helpers.ts`, `helpers.test.ts` | `toLanes(lanes, reviews)` → `{run, review, findings}[]`. `groupFindings(lanes)`: only **done** lanes' findings; per file, sort by `start_line`, sweep-merge while `next.start_line <= curEnd` (inclusive chains). Each group gives `{file, start, end, title (max severity; tie → agent first by name), cells}`; one cell per lane in name order: flagged `{severity: max, title}`, or `did_not_flag` (done) / `did_not_run` (failed, cancelled, or any other non-running status) / `running`. `isConflict` = some done lane has no finding, or the group has more than one distinct severity. Group order: highest severity, then file, then start. | frontend-ui-architecture, next-best-practices, unit-testing (discovery) | typescript-expert | — (NFR-11: no contract) | all AC-33/35/36/37 Verify cases; a 1-agent run is never a conflict | AC-33–37, NFR-11 |
| 17 | client results UI | A `client/src/app/multi-agent/[id]/_components/{MultiRunHeader,LaneHeader,AgentColumns,AgentTabs,Disagreements}/<Name>.tsx` + `<Name>.test.tsx` (+ `styles.ts` where needed) | **Header:** Configure-run link (`configureRunHref(prId)`), title, `page.subtitle`, Columns/Tabs switch (`page.view.*`, buttons with `aria-pressed`), `#number` + title, `page.meta` with `formatDuration(max)` and `formatCost(sum)` from `fanOutTotal`. **LaneHeader:** name (fallback `results.deletedAgent`); running → `results.status.running`; failed or cancelled → status text + `run.error`, no ring; done → `CircularScore` or "—"; `results.laneMeta`. **AgentColumns:** one column per lane; compact cards with `SeverityBadge` + severity text + title + `file:lineLabel`; done with 0 findings → `column.noFindings`; footer `viewTrace` button + `column.findingsCount`. **AgentTabs:** `Tabs` "name score"; a summary card (ring, `review.summary` or `tabs.noSummary`, View trace, meta); collapsed `FindingCard` list with `onAction` → `useFindingAction` (prId), `evalOwner = evalOwnerOf(review)`, and `extraActions` = a disabled Learn `Button` + `results.learnHint` text. **Disagreements:** `conflicts.title`, a `Toggle` wrapped in `role="group"` with aria-label `conflicts.onlyConflicts` (off by default), plain-text rows/cells, and `conflicts.empty` when the toggle is on and there are no conflicts. | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C10, C11, C14, C15, C16 | AC-24 (substring matchers: "#482", "4 agents", "8.2s total", "$0.2000"), 25, 26, 27, 28, 29, 30, 31 ("98% conf", Accept calls mutate with the finding id), 32, 34, 35, 36, 38, 39, 44 | AC-24–32, AC-34–39, AC-44, NFR-8 |
| 18 | client results page | A `client/src/app/multi-agent/[id]/page.tsx`, `page.test.tsx` | Thin page: `useParams().id`, then `useMultiRun`. On 404, `EmptyState` with `results.notFound` + a link to `/multi-agent`. Otherwise `usePullDetail(pr_id)`, `useMultiRunLanes(pr_id, run_ids)`, mode in local state (default columns), header, Columns or Tabs, then Disagreements. `?trace=` holds the drawer run id; View trace and close call `router.replace`. Render `RunTraceDrawer` only after the lanes have loaded, with `key={runId}` and `running={lane?.status==='running'}`, `agentName`, `prNumber`, and the lane's findings. Crumb: `page.crumb` › `#number`. | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C10, C13, C14 | page test (hooks mocked): AC-41 (columns from `run_ids`), AC-43, AC-50 (`?trace=r2` renders the drawer for r2), AC-44 (View trace sets `?trace`) | AC-41, AC-43, AC-44, AC-50, NFR-3 |

### Skill rules per step
- Step 1 · zod:
  - Validate ids at the boundary with `z.string().uuid()` inside the array ("schema-string-validations").
  - Do not add `.min(1)` to `agentIds`. The 400 has to come from the service, and zod would give 422 (`app.ts:157-170`).
  - Export the schema and its `z.infer` type with the same name ("type-export-schemas-and-types").
  - Make `multi_run_id` `.optional()` only, because legacy responses omit it ("schema-avoid-optional-abuse").
- Step 2 · drizzle-orm-patterns: declare the FK with an arrow function, `references(() => multiAgentRuns.id, …)`.
- Step 2 · postgresql-table-design:
  - PostgreSQL does not index FK columns, so add `index('agent_runs_multi_agent_run_id_idx')`.
  - Specify `ON DELETE SET NULL`.
  - Use snake_case column names.
- Step 2 · onion-architecture: schema files are infrastructure; no logic in them.
- Steps 4 and 7 · onion-architecture:
  - drizzle stays in repository files.
  - Return DTO/contract shapes (`MultiRunDetail`, `AgentRunEstimate`), never `*Row`.
  - Filter by `workspace_id` in the query, not afterwards.
- Steps 4 and 7 · drizzle-orm-patterns:
  - Write the estimate as one statement. Use a drizzle subquery with `sql<number>` for `row_number()`/`avg`, or `db.execute(sql\`…\`)` with bound params.
  - Never interpolate strings.
- Step 5 · onion-architecture: change orchestration only. Do not move I/O or alter behaviour inside `runOneAgent`, and keep per-job error isolation.
- Step 6 · onion-architecture:
  - The route makes one service call per branch.
  - The service throws `AppError` subclasses and has no `reply.code`.
  - All validation happens before the first insert, so no partial rows are left (AC-17).
- Step 6 · fastify-best-practices:
  - Schema-first: `params` + `response` on the new GET.
  - Keep the existing `config.rateLimit` on `/pulls/:id/review`.
  - async handlers only.
- Steps 6 and 7 · security:
  - Scope every id (PR, agent, multi-run) to `workspaceId` and answer 404 for foreign ids (NFR-6).
  - Never echo raw DB errors.
  - Malformed ids are rejected by zod before any query.
- Step 7 · fastify-best-practices: register `/agents/run-estimates` as a static route in the same plugin; no param clash.
- Step 7 · zod: response `z.array(AgentRunEstimate)` with no extra keys.
- Step 9 · frontend-ui-architecture:
  - Name lib modules by domain (`multi-run.ts`, `format.ts`).
  - Functions are pure: no React, no fetch.
  - Storage access goes through the two small functions only.
- Step 9 · security: treat localStorage as untrusted. Use `JSON.parse` in try/catch, check the type (`Array.isArray` + every item is a string), and intersect with enabled ids.
- Step 9 · unit-testing:
  - Add an `// Expected:` comment before each assertion.
  - Restore any stubbed `localStorage` in `afterEach`.
  - No snapshots.
- Step 10 · react-best-practices:
  - The only `useEffect` syncs to an external system (query invalidation) and declares all its dependencies.
  - Never copy query data into `useState`.
- Step 10 · frontend-ui-architecture:
  - Use query keys `["multi-run", id]` and `["agent-run-estimates"]`.
  - Invalidation goes in the mutation definition (`useRunReview.onSuccess`); UI reactions stay at the call site.
- Step 10 · react-testing-library: use `renderHook` with a fresh `QueryClient({ defaultOptions: { queries: { retry: false } } })` wrapper per test.
- Steps 11 and 12 · frontend-ui-architecture:
  - Promote only on a second consumer; the results page is that consumer.
  - Shared components take data through props and call no route code.
  - Keep the existing folder shape; do not start a second convention.
- Steps 11 and 12 · react-best-practices: no behaviour change while moving; the new prop is a composition slot, not a boolean.
- Steps 11 and 12 · react-testing-library:
  - Query by role and text.
  - Assert absence with `queryBy…`.
- Step 11 · next-best-practices: `page.tsx` keeps `"use client"`; change the import only.
- Step 13 · react-best-practices:
  - Derive the effective selection; do not sync it with an effect.
  - Keys use agent ids.
  - Icon-only controls get an `aria-label`.
  - Escape closes the popover.
  - The error uses `role="alert"`.
- Step 13 · next-best-practices: use `next/link` for the notice link and `useRouter` from `next/navigation`.
- Step 13 · react-testing-library: mock `@/lib/hooks/*` and `next/navigation`, and use `fireEvent` (C14).
- Step 14 · react-testing-library: scope the group check with `within`.
- Step 14 · react-best-practices: no rule applies to a data-only nav entry; the rule applies to the test file only.
- Step 15 · next-best-practices:
  - URL state (`?pr=`) is read with `useSearchParams` inside a client page; the root layout's Suspense boundary covers the CSR bailout.
  - Confirm with `pnpm build`.
- Step 15 · react-best-practices:
  - Total and selection are computed during render.
  - Early returns for empty and loaded states.
  - Description is rendered as text, never as HTML.
- Step 15 · frontend-ui-architecture:
  - The page file is thin.
  - Card and list live in `_components/ConfigureRun/`.
- Step 15 · react-testing-library: one happy path plus the edge that matters per AC; no `setTimeout` waits; use `findBy` for async.
- Step 16 · frontend-ui-architecture: grouping is a pure domain function colocated with its only consumer, `Disagreements`.
- Step 16 · unit-testing: build inputs inline, no clock, and an `// Expected:` comment per assertion.
- Step 16 · next-best-practices: no rule applies (a pure `.ts` file under `app/`).
- Step 17 · react-best-practices:
  - Each component stays under about 200 lines; split by lane header and cards.
  - No business rule in JSX: status, verdict and conflict come from helpers.
  - Never write `{count && …}`.
  - Keys are run ids, finding ids and `file:start`.
- Step 17 · frontend-ui-architecture: components render only; data comes from page props; mutations go through `useFindingAction`.
- Step 17 · react-testing-library: render with `NextIntlClientProvider` messages `{ runs, prReview }` (FindingCard uses `prReview`); query by role.
- Step 17 · next-best-practices: Configure link via `next/link`.
- Step 18 · next-best-practices:
  - `useParams`/`useSearchParams` in a `"use client"` page.
  - The page stays thin.
  - The page path segment is `[id]`.
- Step 18 · react-best-practices: the drawer's mount waits for loaded data instead of mirroring props into state (its initial `tab` comes from `running`).
- Step 18 · react-testing-library: mock `next/navigation` (`useParams`, `useSearchParams`, `useRouter`) and the hooks.

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS0 foundation | implementer | 1, 2, 3 | Both `vendor/shared/contracts/{platform,review-api}.ts` copies; `server/src/db/schema/runs.ts`; new `server/src/db/migrations/0016_*` + `meta/*`; `client/messages/en/{runs,prReview}.json` | — | 1 (alone; short) |
| WS1 server | implementer | 4–8 | `server/src/modules/reviews/{repository.ts, repository/run.repo.ts, run-executor.ts, service.ts, routes.ts}`; `server/src/modules/agents/{repository,service,routes}.ts`; `server/test/multi-agent-review.it.test.ts` | WS0 | 2 |
| WS2 client-A | implementer | 9–15 | `client/src/lib/{format.ts, format.test.ts, multi-run.ts, multi-run.test.ts}`; `client/src/lib/hooks/{reviews.ts, multi-run.ts, multi-run.test.tsx}`; `client/src/components/run-trace/**` (+ old drawer folder deleted); `client/src/components/finding-card/**` (+ old folders deleted); PR route `page.tsx`, `FindingsPanel.tsx`, `DiffTab.tsx`, `ReviewRunAccordion.tsx`, `RunReviewDropdown/**`; `client/src/vendor/ui/nav.ts`; `client/src/components/app-shell/Sidebar.test.tsx`; `client/src/app/multi-agent/page.tsx`, `client/src/app/multi-agent/_components/ConfigureRun/**` | WS0 | 2 (parallel with WS1; different package) |
| WS3 client-B | implementer | 16–18 | `client/src/app/multi-agent/[id]/**` | WS0, WS2 | 3 |
| Integration | main session | — | — | all | last |

Rules for streams:
- Each stream brief lists the other streams' files as foreign.
- WS1 and WS2 run only their own package's typecheck and tests. WS1 runs `pnpm exec vitest run multi-agent-review.it reviews.it`. WS2 and WS3 run `pnpm exec vitest run <ComponentName>` (C18).
- WS0 runs the `diff -r` check, `cd server && pnpm typecheck && pnpm exec vitest run eval-contracts-mirror`, and `cd client && pnpm typecheck`. It shows the generated SQL in its report.
- **Suggestion:** ask the user to commit after WS0 and after wave 2 as revert points (root INSIGHTS "A stopped subagent leaves half-done edits"). Only the user commits.

### Contract changes
- `RunRequest.agentIds` (both copies). Consumers: `server/src/modules/reviews/routes.ts`; client `useRunReview`. MCP sends `{agentId}` only (`mcp/src/adapters/http-api.ts:43`) and is unaffected.
- `ReviewRunResponse.multi_run_id` (optional). Consumers: client `useRunReview` callers. MCP re-declares its own schema, and zod strips unknown keys.
- New `MultiRunDetail` and `AgentRunEstimate`. Consumers: the two new routes and the client hooks. `MultiAgentRun`/`AgentColumn`/`Conflict` stay untouched (D19).

### Migrations
- Needed: **yes**. Edit `server/src/db/schema/runs.ts`, then `cd server && pnpm db:generate` creates `0016_*.sql`. Expected SQL: `ADD COLUMN "multi_agent_run_id" uuid`, FK to `multi_agent_runs(id)` `ON DELETE set null`, `CREATE INDEX "agent_runs_multi_agent_run_id_idx"`.
- ⚠ **Generate only.** Applying it to the dev DB (`pnpm db:migrate` / `./scripts/dev.sh`) is a **user gate**. Integration tests apply it on their own throwaway testcontainers DB (`test/helpers/pg.ts` → `runMigrations`), which needs no approval but needs Docker. Manual UI checks against the dev stack need the user's approval to migrate first.

### Verification (run in this order, by the main session after all streams)
1. `diff -r server/src/vendor/shared client/src/vendor/shared` — must print nothing (NFR-12).
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'` — server unit, including the mirror test.
3. `test -f mcp/dist/index.js || (cd mcp && npm ci && npm run build)`, then `cd server && pnpm exec vitest run .it.test` — Docker. Covers the new suite, the unchanged `reviews.it.test.ts`, and `mcp-bridge.it.test.ts` (NFR-13). If `run-skills.it.test.ts` fails, rerun it alone first (server INSIGHTS open question).
4. `cd client && pnpm build` — regenerates `.next/types` for the new routes (`client/CLAUDE.md` Gotchas) and proves `next build`.
5. `cd client && pnpm typecheck && pnpm test`.
6. `grep -rnE '^import \{[^}]*\} from "@devdigest/shared"' client/src | grep -v 'import type'` — must print nothing for new and changed files (C13).
7. `grep -rnE "drizzle-orm|db/schema|db/client" server/src/modules/reviews/service.ts server/src/modules/agents/service.ts server/src/modules/reviews/routes.ts server/src/modules/agents/routes.ts` — expect only pre-existing legacy hits (the onion checklist).
8. `git status --porcelain -- agent-runner mcp reviewer-core server/src/db/migrations` — expect only the new `0016_*` files and `meta/*` (C5, C19).
9. Not run by agents: NFR-9 keyboard walk-through (manual, by the user, after the migration gate). e2e is not needed, because no `e2e/specs/*` flow covers the Run Review menu.

**Changed-file list for the architecture-reviewer brief:**
- Server:
  - `server/src/db/schema/runs.ts`
  - `server/src/db/migrations/0016_*`
  - `server/src/modules/reviews/{routes,service,run-executor,repository}.ts`
  - `server/src/modules/reviews/repository/run.repo.ts`
  - `server/src/modules/agents/{routes,service,repository}.ts`
  - `server/test/multi-agent-review.it.test.ts`
- Contracts:
  - `{server,client}/src/vendor/shared/contracts/{platform,review-api}.ts`
- Client:
  - `client/src/lib/{format,multi-run}.ts` (+ tests)
  - `client/src/lib/hooks/{reviews,multi-run}.ts` (+ test)
  - `client/src/components/run-trace/**` and `client/src/components/finding-card/**` (moved)
  - PR route: `page.tsx`, `FindingsPanel.tsx`, `DiffTab.tsx`, `ReviewRunAccordion.tsx`, `RunReviewDropdown/**`
  - `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/Sidebar.test.tsx`
  - `client/src/app/multi-agent/**`
  - `client/messages/en/{runs,prReview}.json`

Review focus: layer direction; the AC-45 single drawer; the shared component boundaries (no route imports from `src/components`); no runtime `@devdigest/shared` imports.

### Acceptance criteria (definition of done)
- AC1 AC-1/3/4/5/6/7/8/9/12/18 (menu) — `RunReviewDropdown.test.tsx` (one test per spec AC, named after it).
- AC2 AC-2 — `multi-run.test.ts` (`preselectAgentIds`) + `RunReviewDropdown.test.tsx` + `ConfigureRun.test.tsx`.
- AC3 AC-10, AC-11, NFR-2 — `multi-agent-review.it.test.ts` "estimates…"; NFR-2 by inspection of `AgentsRepository.runEstimates` (single statement, `rn <= 10`).
- AC4 AC-13, AC-20–23 — `ConfigureRun.test.tsx`; AC-12 also in `format.test.ts`.
- AC5 AC-14, AC-15, AC-16, AC-17, AC-40, AC-42, NFR-1, NFR-4, NFR-5, NFR-6 — `multi-agent-review.it.test.ts`, one `it` per id.
- AC6 AC-19 — `Sidebar.test.tsx` "Multi-Agent Review".
- AC7 AC-24–32, AC-34–39, AC-44 — tests for `MultiRunHeader`, `LaneHeader`, `AgentColumns`, `AgentTabs` and `Disagreements`.
- AC8 AC-33, AC-35–37, NFR-11 — `Disagreements/helpers.test.ts`; NFR-11 by inspection (no contract file changed for grouping).
- AC9 AC-41, AC-43, AC-50 — `client/src/app/multi-agent/[id]/page.test.tsx`.
- AC10 AC-45 — inspection: `grep -rn "RunTraceDrawer" client/src` shows a single implementation under `client/src/components/run-trace/`, imported by both pages.
- AC11 AC-46–49 — `client/src/components/run-trace/RunTraceDrawer.test.tsx`.
- AC12 NFR-3, NFR-7, AC-26 — `client/src/lib/hooks/multi-run.test.tsx`; NFR-3 also by inspection of `MULTI_RUN_POLL_MS = 3000`.
- AC13 NFR-8, NFR-10 — inspection: every status, severity and verdict cell has text; no literal UI strings in new TSX; costs go through `formatCost`.
- AC14 NFR-9 — manual keyboard demonstration by the user.
- AC15 NFR-12 — Verification 1 + `eval-contracts-mirror.test.ts`.
- AC16 NFR-13 — `reviews.it.test.ts` and `mcp-bridge.it.test.ts` pass unchanged (Verification 3).
- AC17 technical — Verification 2, 4, 5, 6, 7 and 8 pass.

### Out of scope (other agents or the user)
- Spec changes, including correcting EC-25 and the cost wording: the user / caller.
- Architecture review (one `architecture-reviewer` run), plan verification (one `plan-verifier` run), security review: separate agents.
- `/pr-self-review`, commit, push, and **applying the migration**: the user.
- `.claude/**` (for example adding a `unit-testing` row to `routing.md`): main session only, and not part of this feature.

### Risks / open questions
- If a page reload lands with `?trace=`, the drawer must not mount before the lanes load. Its initial tab comes from `running` (`RunTraceDrawer.tsx:45`). Step 18 handles this by mounting only after load, with `key={runId}`.
- Between a lane turning `done` and its review refetch, a column can show "No findings." for one poll. The invalidate-on-finish effect in `useMultiRunLanes` keeps this to one round-trip.
- `usePrRuns` (PR page) still polls at 4 s. Only the results page observer uses 3 s. Both share the `["pr-runs", prId]` cache, as intended.
- "Configure agents…" from a PR whose repo is not the active repo shows no PR selected, because AC-21 lists the active repo's PRs only. This is acceptable under the spec.
- `FindingsTab.tsx:158` has a hard-coded empty-state text that still says "run all enabled agents". It is outside SPEC-04, so it is left as is; tell the user.
- The global mutation `onError` toast (`client/src/lib/providers.tsx:42`) also fires on start errors, so the user sees the inline AC-18 message plus a toast. This is existing behaviour.
- With no concurrency cap, provider 429s can fail lanes. This is accepted (EC-20, D1).

### Candidate insights (for the caller to record via engineering-insights)
- Shared `@devdigest/ui` `Dropdown` closes on every item click, so any multi-select menu needs its own popover. → `client/INSIGHTS.md`.
- SPEC-04 EC-25 assumes runs keep the agent name. `agent_runs` has no name column, and runs and reviews get names by joining `agents`, so a deleted agent shows `null` everywhere. → root `INSIGHTS.md`.
- `@devdigest/ui` `Sidebar` renders hard-coded `NAV` labels, and `shell.nav.*` i18n keys are never read by it. → `client/INSIGHTS.md`.
## Amendment 1 (2026-12-18, main session; user: "fix what you consider essential")
Reason: code-review found (confirmed) that `/multi-agent` pages use the stored active repo (`dd-repo` / first repo), not the PR's repo, because `/multi-agent` has no `/repos/:id` path segment and `PrMeta`/`PrDetail` carry no repo id. Effects: "Configure agents…" from a PR of a non-stored repo opens Configure run with no PR preselected (breaks AC-8); results-page FindingCard file links / eval owner point at the wrong repo.

Steps (treated as gaps G6, G7):
- A1 (contracts, both copies byte-identical): `MultiRunDetail` gains `repo_id: z.string().uuid()`.
- A2 (server `run.repo.ts` `getMultiAgentRun`): return `repo_id` = the PR's `pulls.repo_id` (join or second workspace-scoped select). Extend the existing AC-41/42 it-test to assert `repo_id`.
- A3 (client `lib/multi-run.ts`): `configureRunHref(prId?, repoId?)` → `/multi-agent?pr=<enc>&repo=<enc>` (omit empty params). Update callers: `RunReviewDropdown` passes the route `repoId`; `MultiRunHeader` passes `multi.repo_id`; `ConfigureRun`'s PR selector keeps the current repo. Update `multi-run.test.ts`.
- A4 (client `ConfigureRun`): when `?repo=` names a known repo different from the active one, call `useActiveRepo().setRepoId(repo)` (effect on that param) so `usePulls` lists that repo's PRs and `?pr=` is preselected. Test: `?repo=B&pr=<B's PR>` with stored repo A → PR preselected.
- A5 (client `multi-agent/[id]/page.tsx`): resolve the repo as `repos.find(r => r.id === multi.repo_id)` and pass its `full_name` to `AgentTabs` instead of `activeRepo?.full_name`. Page test asserts the repo used comes from `repo_id`.

## Amendment 2 (2026-12-18, main session; user request after manual testing → SPEC-04 D20, AC-51..AC-56)
Problem: a multi-run cannot be reached again from the UI — the sidebar item always opens Configure run.
Single stream (one `implementer`, fix mode). No migration. Gaps G14–G18.

- B1 (contracts, both copies byte-identical, `review-api.ts`):
  ```ts
  export const MultiRunSummary = z.object({
    id: z.string(), pr_id: z.string(), repo_id: z.string().uuid(),
    pr_number: z.number().int(), pr_title: z.string(), created_at: z.string(),
    agent_count: z.number().int(), running_count: z.number().int(), failed_count: z.number().int(), // failed = failed + cancelled
  });
  export const MultiRunListQuery = z.object({ repoId: z.string().uuid() });
  ```
- B2 (server `reviews/repository/run.repo.ts` + `repository.ts` passthrough): `listMultiAgentRuns(db, workspaceId, repoId, limit = 20)` — ONE drizzle query: `multi_agent_runs` inner join `pull_requests` on `pr_id` (filter `multi_agent_runs.workspace_id = ws` AND `pull_requests.repo_id = repoId` AND `pull_requests.workspace_id = ws`), left join `agent_runs` on `multi_agent_run_id`, group by group row + PR number/title, counts via `count(*) filter (where …)` cast to int, order `ran_at desc, id desc`, limit 20. Foreign repo → `[]` (AC-56).
- B3 (server `reviews/service.ts` `listMultiRuns(ws, repoId)` + `reviews/routes.ts`): `GET /multi-agent-runs` with `{ querystring: MultiRunListQuery, response: { 200: z.array(MultiRunSummary) } }`; update the route-map comment. Extend `server/test/multi-agent-review.it.test.ts`: two multi-runs → newest first with counts (one failed lane via `m-fail`), other workspace's repo id → `[]`.
- B4 (client `lib/hooks/multi-run.ts` + test): `useMultiRuns(repoId)` — `enabled: !!repoId`; `refetchInterval` `MULTI_RUN_POLL_MS` while any row has `running_count > 0`, else false. Add `listMultiRuns` to `lib/api.ts` usage pattern as the other hooks do.
- B5 (client routes): move the Configure run entry from `client/src/app/multi-agent/page.tsx` to `client/src/app/multi-agent/new/page.tsx` (same `ConfigureRun`, keep `_components/ConfigureRun` where it is). `configureRunHref` → `/multi-agent/new?pr=&repo=` (update `multi-run.test.ts` and every test expecting `/multi-agent?…`). Breadcrumbs: first crumb "Multi-Agent Review" links to `/multi-agent` on the Configure run and results pages (if `AppShell` crumbs support `href`; otherwise leave crumbs as is).
- B6 (client `client/src/app/multi-agent/page.tsx` + `_components/RecentRuns/{RecentRuns.tsx,styles.ts,index.ts,RecentRuns.test.tsx}`): page title "Multi-Agent Review", "New multi-agent run" primary button → `configureRunHref(null, activeRepo?.id)`; list from `useMultiRuns(activeRepo?.id)`; each row is a `next/link` to `multiRunHref(id)` showing `#pr_number · pr_title`, `"{n} agents"`, status label (AC-52: running / "{n} failed" / done) as text, and the start time (existing relative-time helper if one exists in `lib/format.ts` or elsewhere, otherwise locale date-time). Loading → skeleton; empty → `EmptyState` "No multi-agent runs yet" + the button (AC-55); error → inline error. All strings in `client/messages/en/runs.json` (new `list.*` keys). Tests for AC-51..AC-55.
- B7: sidebar item still `/multi-agent` (now the list) — update `Sidebar.test.tsx` only if its wording names Configure run. `activeKeyFor("/multi-agent/new")` must be `multi-agent` (add assertion).
