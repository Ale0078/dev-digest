# Insights — server

Non-obvious lessons for this module. Append-only, newest first inside each section.
Written via the `engineering-insights` skill — see `.claude/skills/engineering-insights/SKILL.md`.

## What Works
<!-- Approaches and solutions that worked here, verified in a session. -->

### 2026-11-27 · Testing an LLM failure path: give `MockLLMProvider` a fixture that fails the schema
**What:** `MockLLMProvider.completeStructured` `safeParse`s the `structuredBySchema[schemaName]` fixture against `req.schema` and throws when the parse fails. So a deliberately invalid fixture, e.g. `{ conventions: [{ rule: 1 }] }`, simulates a provider/model error with no extra mock. `test/conventions.it.test.ts` uses this to check that the service maps it to `ExternalServiceError` (502). For a file-reading service, the integration test writes a real clone with `mkdtemp`, inserts the repo with `clonePath`, and overrides `repoIntel` with a stub exposing only the methods the service calls (cast to `RepoIntel`). **Why it matters:** You need no new mock class and no `vi.spyOn` to cover error branches. **Where:** `server/src/adapters/mocks.ts` (`MockLLMProvider`), `server/test/conventions.it.test.ts`

### 2026-11-26 · Assert on the real prompt via `MockLLMProvider.calls`; no capturing wrapper needed
**What:** `MockLLMProvider.calls[i].req.messages` holds the full messages array sent to the model. Filter on `method === 'completeStructured'`. `test/run-skills.it.test.ts` uses it to check `## Skills` placement and order in the system message. **Why it matters:** Prompt-content integration tests are a few lines long. **Where:** `server/src/adapters/mocks.ts` (`MockLLMProvider`), `server/test/run-skills.it.test.ts`

## What Doesn't Work
<!-- Dead ends and antipatterns: what was tried, why it failed, what to do instead. -->

## Codebase Patterns
<!-- Conventions and architectural decisions the code alone does not make obvious. -->

### 2026-12-12 · Linking a skill does not bump `agents.version`, so the version alone does not identify an agent's config
**What:** `isConfigChange` (`server/src/modules/agents/helpers.ts`) compares only name, description, provider, model, systemPrompt, strategy, ciFailOn and repoIntel. `AgentsService.setSkills`/`linkSkill` write `agent_skills` without a new `agent_versions` row, and `agent_versions.config_json.skills` holds skill ids only, not skill versions. `agent_runs` has no agent-version column either (only `run_traces.trace.config.version`). **Why it matters:** Anything that must reproduce or compare a configuration (SPEC-03 eval runs) has to store its own snapshot: provider, model, system prompt and each skill with its `skill_versions` version, not just `agents.version`. **Where:** `server/src/modules/agents/{helpers,service,repository}.ts`

### 2026-12-05 · Blast Radius: facade fixed; `getResolvedCallers` inner-joins `file_rank`
Supersedes: 2026-12-05 · `repoIntel.getBlastRadius` is half-built (the D1 per-symbol cap and D2 `index_partial` defects are now fixed; the ripgrep fallback D3 remains)
**What:** `getResolvedCallers` inner-joins `file_rank`. A caller file without a rank row never appears, and neither does a self-reference, so a test of the declaring-file exclusion in `toBlastRadius` must also insert a `file_rank` row for the declaring file. The seeded `acme/payments-api` is now `full`-indexed by the insert-only `seedBlastDemo`. Its `file_rank` rows cover only caller files, so PR #482's "high blast risk" review note is unchanged. **Why it matters:** Without the rank row a self-exclusion test passes vacuously. A `file_rank` row on a PR's changed files changes the review prompt in every it-test. **Where:** `server/src/modules/repo-intel/repository.ts` (`getResolvedCallers`), `server/src/db/seed-blast-demo.ts`, `server/test/blast.it.test.ts`

### 2026-12-05 · `repoIntel.getBlastRadius` is half-built: global cap, no `index_partial`, ripgrep fallback
**What:** The persistent path (`tryPersistentBlast`) caps callers with `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` over the whole list, not per symbol. It returns `degraded: false` for a `partial` index, so `index_partial` is never reported. With no index or the flag off, it falls back to ripgrep plus clone reads and reports `no_data` instead of `flag_off`. `BFS_DEPTH` is used only by critical paths, not by blast. **Why it matters:** A consumer that must not reparse (Blast Radius, P2) should first gate on `getIndexState().status` being `full` or `partial`, and the per-symbol cap must be fixed in the facade. **Where:** `server/src/modules/repo-intel/service.ts` (`tryPersistentBlast`, `getBlastRadius`), `constants.ts` (`BFS_DEPTH`)

### 2026-12-05 · Brief integration tests must disable the seeded agents; `forBrief` reads every enabled agent of the workspace
**What:** `ProjectContextService.forBrief` takes documents from all `agents.enabled = true` rows of the workspace, and `seed()` creates enabled agents. A test that asserts the document set or order (`test/brief.it.test.ts`) therefore runs `update agents set enabled=false` after seeding, and inserts its own agents with explicit `createdAt` (the order key; `id` breaks ties). Also `NODE_ENV=test` never registers the rate-limit plugin, so the POST `config.rateLimit` of `modules/brief/routes.ts` can only be checked by reading the route. **Why it matters:** Without the reset, seeded agents' attachments leak into every prompt assertion. **Where:** `server/test/brief.it.test.ts`, `server/src/modules/project-context/service.ts` (`forBrief`)

### 2026-12-05 · Intent (M3) has no server tests; LLM key `ConfigError`s name the env var, not Settings; ripgrep blast is always `degraded`
**What:** Found while planning SPEC-02 (checked in code):
- `server/test/` has no intent test at all. `IntentService.gatherIssues` and the link loop in `gather` are pinned by code only.
- `Container.buildLlm` throws `ConfigError('OPENAI_API_KEY is not configured')` / `OPENROUTER_API_KEY …`, which says nothing a UI user can act on.
- `repoIntel.getBlastRadius` on the ripgrep fallback always returns `degraded: true, degradedReason: 'no_data'`, even when it found callers.

**Why it matters:** Add regression tests before refactoring intent. A user-facing feature must catch and re-throw the key error with a message that names Settings. Don't treat `degraded` as "no data"; check the changed symbols. **Where:** `server/src/modules/intent/service.ts`, `server/src/platform/container.ts` (`buildLlm`), `server/src/modules/repo-intel/service.ts` (`getBlastRadius`), plan `specs/plans/spec-02-pr-brief.md`

### 2026-12-05 · A review is fully readable once its run is `done`; only `run_skills` and the trace lag
**What:** In `ReviewRunExecutor.runOneAgent`, `insertReview` and `insertFindings` run before `completeAgentRun({status:'done'})`; only `run_skills` and `saveRunTrace` come after. `POST /pulls/:id/review` is fire-and-forget (`ReviewService.runReview` → `void this.executor.executeRuns`). So an HTTP client (the planned `mcp/` server) can poll `GET /pulls/:id/runs` until the status leaves `running` and then read `GET /pulls/:id/reviews` filtered by `run_id`, with no trace wait. **Why it matters:** The `waitForPrRuns` trace wait is only needed by code that reads `run_skills` or the trace. Don't add it to review/finding readers. If `runOneAgent` is reordered, this contract breaks. **Where:** `server/src/modules/reviews/run-executor.ts` (`runOneAgent`), `server/src/modules/reviews/service.ts` (`runReview`), `specs/plans/m4-devdigest-mcp.md` (P5)

### 2026-11-27 · `src/prompts/*.md` templates are missing from `pnpm build` output; keep new LLM prompts in TS
**What:** `renderPrompt` / `loadPromptTemplate` (`platform/prompts.ts`) read `.md` templates next to the compiled module. But `server/package.json` `build` is plain `tsc -p tsconfig.json`, which never copies `src/prompts` into `dist/prompts`. Nothing in `src/` calls `renderPrompt` yet; `onboarding.system.md` is unused. The conventions extractor therefore keeps its system prompt as the `SYSTEM_PROMPT` constant in `modules/conventions/helpers.ts`. **Why it matters:** A feature that uses `renderPrompt` works under `tsx`/vitest and throws ENOENT in a built server. Either keep prompt text in a TS module, or add a copy step to `build` first. **Where:** `server/src/platform/prompts.ts`, `server/package.json` (`build`)

### 2026-11-26 · The seed must stay insert-only for user-editable rows: `dev.sh` re-seeds on every start
**What:** `./scripts/dev.sh` runs `pnpm db:seed` on every start. Seeded `agent_skills` links use `onConflictDoNothing`. An upsert would reset the user's order and enabled choices on every restart. **Why it matters:** Any seed row a user can edit in the UI (links, toggles, skill text) has to be insert-if-missing, not upsert. **Where:** `server/src/db/seed.ts` (Test Quality Reviewer skill links)

### 2026-11-26 · `run_skills` rows exist only for `done` runs, and skill Stats rely on it
**What:** `runOneAgent` writes `run_skills` only after `completeAgentRun(status: 'done')`. The skills Stats queries (`modules/skills/repository.ts`) count those rows without filtering on run status: `pull_rate` = runs with a row ÷ done runs of linked agents. **Why it matters:** If you start writing rows for failed or cancelled runs, `pull_rate` can go above 1. In that case add a `status = 'done'` filter to the numerator. **Where:** `server/src/modules/reviews/run-executor.ts` (`runOneAgent`), `server/src/modules/skills/repository.ts`

### 2026-11-26 · A new run-trace field must be nulled in four places, not only in `getRunTrace`
**What:** M2 added `prompt_assembly.skills_tokens` and `config.skills`. Besides the read-time default in `getRunTrace` (`reviews/repository/run.repo.ts`), every trace writer must set the field: the success trace in `ReviewRunExecutor.runOneAgent`, the failure trace `traceFromBuffer` (`reviews/run-executor.ts`), `buildRunTrace` and `emptyPromptAssembly` (`platform/trace-builder.ts`). **Why it matters:** Miss a writer and failed runs store traces without the field, so the client sees `undefined` instead of `null`. **Where:** the files above. Supersedes: 2026-11-21 · New `RunStats` fields need a read-time default; trace jsonb is never migrated (still true, this adds the writer side).

### 2026-11-21 · New `RunStats` fields need a read-time default; trace jsonb is never migrated
**What:** `run_traces.trace` is a jsonb `RunTrace`. A SQL migration doesn't touch it, so traces saved before a new `RunStats` field existed lack that key. Make the field `.nullish()` in the contract and normalise it in `getRunTrace`, which is how `stats.cost_usd ?? null` is handled. **Why it matters:** Otherwise old runs return `undefined`, and the client breaks or shows wrong values while every new-run test passes. **Where:** `server/src/modules/reviews/repository/run.repo.ts` (`getRunTrace`), `server/src/vendor/shared/contracts/trace.ts` (`RunStats`)

## Tool & Library Notes
<!-- Dependency, tooling, and CI quirks. -->

### 2026-12-18 · `mcp-bridge.it.test.ts` silently skips (5 skipped, exit 0) when `mcp/dist` is not built
**What:** In a fresh worktree the bridge suite reported "5 skipped" and the run still exited 0, so NFR "MCP unaffected" looked green without running. After `cd mcp && npm ci && npm run build` all 5 ran and passed. A fresh worktree also needs `cd reviewer-core && npm ci` before `server` typecheck (root INSIGHTS 2026-11-26). **Why it matters:** When a change touches a route `mcp/` calls, build `mcp/` first and check the bridge suite's count is "passed", not "skipped". **Where:** `server/test/mcp-bridge.it.test.ts`

### 2026-11-26 · Zip import limits come from fflate's `filter`; multipart is scoped to the skills plugin
**What:** The `unzipSync` `filter` callback receives each entry's name and declared `originalSize` before anything is inflated. Returning `false` lets you enforce entry count, total size and unsafe paths without decompressing. `@fastify/multipart` is registered inside the skills route plugin, which is not wrapped in `fastify-plugin`, so `req.file()` exists only there. `file.toBuffer()` throws `app.multipartErrors.RequestFileTooLargeError` past `limits.fileSize`. It is mapped to `PayloadTooLargeError` (413), because otherwise the global handler returns `internal_error`. **Why it matters:** Reuse this pattern for any other upload, and keep it out of `app.ts`. **Where:** `server/src/modules/skills/import-parser.ts`, `server/src/modules/skills/routes.ts`

### 2026-11-26 · `pnpm typecheck` never checks `test/**`; type errors in tests only show at vitest runtime
**What:** `server/tsconfig.json` includes only `src/**`. vitest strips types, so a wrong type in `test/*.ts` passes both typecheck and tests, and type-only imports are never checked. **Why it matters:** Don't rely on `pnpm typecheck` to catch test-helper drift after a contract change. Run the tests, or `tsc --noEmit` with a config that includes `test/`. **Where:** `server/tsconfig.json`

### 2026-11-24 · `dependency-cruiser` is a runtime dep for indexing, not an architecture linter
**What:** `dependency-cruiser` is listed in `server/package.json` `dependencies`, but its only user is the repo-intel import-graph adapter `DepCruiseGraph` (`src/adapters/depgraph/index.ts`), which analyses the *imported user repos*. There is no `.dependency-cruiser.*` config and no lint script, so nothing checks this repo's own layer boundaries. **Why it matters:** Don't assume layer rules are machine-checked. The `onion-architecture` skill is enforced only by its checklist. To add a real check, write a separate config plus a `lint:arch` script, and don't touch the `DepCruiseGraph` options. **Where:** `src/adapters/depgraph/index.ts` (`DepCruiseGraph`), `.claude/skills/onion-architecture/references.md`

## Recurring Errors & Fixes
<!-- Exact error text → root cause → fix. -->

### 2026-12-05 · Fixed: Resync never cleared a `partial` index
**What:** `resyncRepo` used to run only `runIncremental`, and the incremental pass keeps `'full'` only when the prior status was already full (`clean && state.status === 'full'`). A partial index therefore stayed partial after every Resync, even on a clean pass, and the Blast radius "index is partial" badge's Resync button did nothing. Now `resyncRepo` runs `indexRepo` (a full rebuild) when the prior status is not `full`. To reproduce the badge for a demo, run `update repo_index_state set status='partial'` and then press Resync. **Why it matters:** Any "repair the index" action must go through the full indexer; an incremental pass cannot upgrade the status. **Where:** `server/src/modules/repo-intel/service.ts` (`resyncRepo`), `pipeline/incremental.ts`, `test/repo-intel-resync.test.ts`

### 2026-11-27 · Fixed: `run-skills.it.test.ts` flake (`run_skills` rows `[]` / "Cannot read properties of undefined (reading 'skills')")
Supersedes: 2026-11-27 · `run-skills.it.test.ts` failed once… and · `run-skills.it.test.ts` flake recurs (Open Questions)
**What:** `ReviewRunExecutor.runOneAgent` sets `status: 'done'` (`completeAgentRun`) *before* it writes `run_skills` and `saveRunTrace`. `waitForPrRuns` returned on the status alone, so the test read `run_skills` and the trace mid-write. Fix: `waitForPrRuns` also waits for each terminal run's `run_traces` row (every terminal path — done, failed, cancelled — saves the trace last). After the fix: 5/5 full `.it.test` runs green (was 2 failures in 5). **Why it matters:** Any test that asserts on rows written after `completeAgentRun` must wait for the trace, not the status. The same ordering means a client reacting to a `done` SSE/status can briefly see a run with no trace. **Where:** `server/test/helpers/runs.ts` (`waitForPrRuns`), `server/src/modules/reviews/run-executor.ts` (`runOneAgent`)

## Session Notes
<!-- Dated summaries — only for sessions that produced at least one insight above. -->

## Open Questions
<!-- Unresolved or unverified — not yet safe to act on. -->

### 2026-11-27 · `run-skills.it.test.ts` flake recurs: 3 of 7 full runs during M3
**What:** In the M3 session the same test failed in 3 of 7 full `vitest run .it.test` runs, with two different errors: `AssertionError` at `test/run-skills.it.test.ts:176` (`run_skills` rows `[]`) and `TypeError: Cannot read properties of undefined (reading 'skills')` at `:184`. It passed every time it ran alone. M3 added an `await intentService.forReview(...)` before agent runs in `run-executor.ts`; whether that worsens the timing is not established. **Why it matters:** This is no longer a one-off; the test likely reads the trace/run_skills before the run is fully persisted. Fix `waitForPrRuns` (wait for the trace row too) before trusting this suite as a gate. **Where:** `server/test/run-skills.it.test.ts`, `server/test/helpers/runs.ts`

### 2026-11-27 · `run-skills.it.test.ts` failed once in a full `pnpm exec vitest run`, then passed
**What:** "injects only effective skills, in link order, and records run_skills + trace fields" failed once while all 34 files ran in parallel. It passed alone and on the next full run. The failure output wasn't captured, so the cause (probably `waitForPrRuns` timing under load) is unconfirmed. **Why it matters:** If it fails again, rerun it alone before you debug your own change, and capture the assertion text. **Where:** `server/test/run-skills.it.test.ts`, `server/test/helpers/runs.ts`
