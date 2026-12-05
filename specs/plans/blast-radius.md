## Development Plan: Blast Radius (UI block + `get_blast_radius` MCP tool)
**Goal:** Show reviewers what a PR can break: the symbols declared in its changed files, their callers (as `file:line` links to GitHub), and the HTTP endpoints and crons those callers reach. The data comes from the precomputed repo-intel index. The feature appears in a block on the PR Overview tab and in the `devdigest_mcp` tool `get_blast_radius`. There is no re-analysis and no LLM call.
**Non-goals:**
- Transitive (multi-hop) caller analysis. The facade returns direct callers only (see Risks R2).
- Any LLM summary.
- Changes to the indexer pipeline.
- Prior PRs in the MCP tool.
- Recording the demo video and opening the PR (the user does these).
**Spec:** none (brief from the assignment) · **Suggested plan file:** `specs/plans/blast-radius.md`
**Modules touched:** shared-contracts | server | client | mcp | e2e | docs
**Context read:**
- `/CLAUDE.md`, `/INSIGHTS.md`, `TESTING.md`, `.claude/agents/README.md`, `.claude/agents/implementer.md`, `.claude/skills/pr-self-review/references/routing.md`
- `server/CLAUDE.md`, `server/INSIGHTS.md`, `server/src/modules/repo-intel/README.md`
- `client/CLAUDE.md`, `client/INSIGHTS.md`
- `mcp/CLAUDE.md`, `mcp/INSIGHTS.md`, `e2e/CLAUDE.md`
- `specs/plans/m4-devdigest-mcp.md` (constraints C1–C22, stub contract)
- screenshots 2 and 3 (Tree and Graph)

---

### Inventory: what exists vs what is missing (verified this session)

| Piece | State | Evidence |
|---|---|---|
| `repoIntel.getBlastRadius(repoId, files)` | Exists, with **3 defects** for this feature | `server/src/modules/repo-intel/service.ts:220-390` |
| ↳ defect D1: the cap is applied to the **total**, not per symbol | `callers: callers.slice(0, MAX_CALLERS_PER_SYMBOL)` | `service.ts:386` |
| ↳ defect D2: a `partial` index returns `degraded: false` (no `index_partial` reason ever) | `degraded: false` | `service.ts:338`, `:389`; `repository.ts:215-218` ("'partial' is still a working index") |
| ↳ defect D3: with the flag off or no index, it falls back to **ripgrep + re-reading the clone** (`codeIndex.symbols/references`, `readClone`, `extractEndpoints`) and reports `reason:'no_data'`, not `flag_off` | — | `service.ts:222-304` |
| `BlastResult` / `BlastCallerRow` (with `rank`) / `factsByFile` / `DegradedReason` | Exists | `server/src/modules/repo-intel/types.ts:27-87` |
| `MAX_CALLERS_PER_SYMBOL=20`, `BFS_DEPTH=2` | Exist. `BFS_DEPTH` is used only by critical paths (`service.ts:686`), **not** by blast | `server/src/modules/repo-intel/constants.ts:30,49` |
| `file_facts.endpoints` / `file_facts.crons` are **separate jsonb columns** (crons = cron expressions or `job:<kind>`) | Exists | `server/src/db/schema/repo-intel.ts:76-88`; `server/src/adapters/codeindex/extract.ts:202-214` |
| Persistent read methods `getSymbolRows`, `getResolvedCallers` (joins `file_rank`), `getFileFacts` | Exist | `server/src/modules/repo-intel/repository.ts:486-549` |
| Zod `BlastRadius`/`DownstreamImpact`/`BlastCaller`/`ChangedSymbol`, `PrHistory`/`PrHistoryItem` | Exist. They carry **no** `degraded`/`reason`/stats/limits/sha. Both copies are identical (`diff -r` empty today) | `server/src/vendor/shared/contracts/brief.ts:52-80,101-114` |
| Response alias pattern | `SmartDiffResponse = SmartDiff` | `server/src/vendor/shared/contracts/review-api.ts:82-83` |
| Server blast module / route | **Missing** (`modules/index.ts` comment lists "blast" as a future module) | `server/src/modules/index.ts:25` |
| Module template (port + Drizzle repo + thin route + `pullExists` 404) | `smart-diff` | `server/src/modules/smart-diff/{routes,service,types,repository}.ts` |
| Logger-port pattern (`req.log` passed into service) | `IntentLogger` | `server/src/modules/intent/types.ts:88-91`, `intent/routes.ts:34` |
| `GitHubClient` port: **no** "PRs touching files" method; GraphQL is already used | — | `server/src/vendor/shared/adapters.ts:143-172`; `server/src/adapters/github/octokit.ts:366-401` |
| `GET /repos/:id/index-state`, `POST /repos/:id/resync` | Exist | `server/src/modules/repo-intel/routes.ts:31-61` |
| Seed: `acme/payments-api` (no clone), PR #482 "rate limiting" changes `src/middleware/ratelimit.ts` etc.; **no** repo-intel rows | — | `server/src/db/seed.ts:239-290` |
| Client i18n `blast.json` (stat.*, view.*, callerCount, noDownstream, graph.*) | Exists, **unused** | `client/messages/en/blast.json` |
| `githubBlobUrl`, `githubPrUrl` | Exist | `client/src/lib/github-urls.ts` |
| `useRepoIntelStatus`, `useResyncRepoIntel` | Exist | `client/src/lib/hooks/repo-intel.ts:31-50` |
| Blast hook / component | **Missing**. OverviewTab renders `IntentCard` + description only | `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx` |
| PR page passes only `prId`, `prBody` to OverviewTab. `repoFullName` and `pr.head_sha` are available | — | `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:91,146` |
| `@devdigest/ui`: `Badge`, `Button`, `SectionLabel`, `MonoLink` (href → new tab), `Skeleton`, icons `Code`, `CornerDownRight`, `Globe`, `Clock`, `History`, `ChevronRight`. **No** segmented control and no graph component | — | `client/src/vendor/ui/primitives/*`, `vendor/ui/icons.tsx` |
| MCP stub `get_blast_radius` (E13, no HTTP) + tests pinning it | Exists | `mcp/src/tools/get-blast-radius.ts`, `mcp/src/domain/messages.ts:52-53`, `mcp/test/tools.test.ts:79-85`, `mcp/test/inmemory.test.ts:57-60`, `mcp/test/surface.test.ts:60-64` |
| MCP repo+PR → internal id resolution | `resolveTarget(d, repo, pr)` (E2/E3 errors) | `mcp/src/application/deps.ts` |

**Design decisions (planner; the user may override):**
- **DD1 Contract.** Extend `BlastRadius` itself in `brief.ts` (both copies) with `stats`, `degraded`, `reason`, `indexed_sha`, `limits`, and extend `BlastCaller` with `endpoints`/`crons`. The route validates with `BlastRadius` literally (P2). There is no other producer or consumer (`PrBrief.blast` is only type-exported in `client/src/lib/types.ts:35`).
- **DD2 No reparse.** `BlastService` reads `getIndexState` first and calls `getBlastRadius` (once) only when the status is `full` or `partial`. Otherwise it returns an empty degraded result. This means the facade's ripgrep/clone fallback (D3) is never reached from this route. D1 and D2 are fixed inside the facade.
- **DD3 Prior PRs.** Prior PRs get a **separate** route `GET /pulls/:id/prior-prs`. It uses one GitHub GraphQL call through a new `GitHubClient` method, sits behind an in-memory TTL cache, and failures degrade gracefully. This keeps the blast route local and fast.
- **DD4 Links.** Caller links use `indexed_sha` (the `repo_index_state.last_indexed_sha` the line numbers come from), with `pr.head_sha` as the fallback.
- **DD5 Graph.** The graph is plain SVG with a pure layout helper and adds no dependency.
- **DD6 Demo data.** The seed gets insert-only repo-intel demo rows for `acme/payments-api`, so PR #482 shows ≥2 callers, ≥1 endpoint and 1 cron. The same rows drive the integration test, the e2e flow and the demo.

### Constraints
- C1 Dependencies point inward. Routes are thin (schemas, `getContext`, one service call). The service takes interfaces, not `Container`. Drizzle only in `repository.ts`. — source: `onion-architecture` (Hard rules)
- C2 New service wiring lives only in `Container` getters. Tests inject through the existing `ContainerOverrides.repoIntel`/`github`. — source: `server/CLAUDE.md` Conventions; `server/src/platform/container.ts:51-61,191-193`
- C3 Validate with the route's zod schemas (`response: {200: BlastRadius}`). Never hand-roll `.parse`. — source: `server/CLAUDE.md` Conventions
- C4 Throw `AppError` subclasses (unknown PR → `NotFoundError('Pull request not found')` → 404 `not_found`). — source: `server/CLAUDE.md`; `server/src/platform/errors.ts:19-23`
- C5 Another module is used only through its facade or types. `blast/` imports `repo-intel/types.ts` types only, never `repo-intel/repository.ts` or its constants. Limits are injected by `Container`. — source: `onion-architecture` (Cross-module)
- C6 Domain/pure files do no I/O and no implicit `Date.now()`. The clock is injected (`now`). — source: `onion-architecture` (Domain / pure logic)
- C7 Contracts exist in two copies that must stay byte-identical. `diff -r` must be empty, then typecheck every package (server, client, reviewer-core via alias). — source: `/CLAUDE.md` Gotchas; `client/CLAUDE.md` Gotchas; `reviewer-core/tsconfig.json:22`
- C8 A new external call goes port → adapter → mock. GitHub access goes only through `container.github()`. Secrets go only through `SecretsProvider` (already inside the getter). — source: `onion-architecture` (New external system); `server/CLAUDE.md`
- C9 No migration is needed. Existing migrations are immutable, and applying migrations needs user approval. — source: `server/CLAUDE.md` Do not touch
- C10 Tests that import `test/helpers/pg.ts` are named `*.it.test.ts`. — source: `server/CLAUDE.md` Gotchas
- C11 `pnpm typecheck` does not check `server/test/**`, so tests must be run. — source: `server/INSIGHTS.md` → "`pnpm typecheck` never checks `test/**`"
- C12 The seed stays insert-only, because `dev.sh` re-seeds on every start. — source: `server/INSIGHTS.md` → "The seed must stay insert-only…"
- C13 Client data flows component → `src/lib/hooks/*` → `src/lib/api.ts`. No `fetch` in components. — source: `client/CLAUDE.md` Conventions
- C14 Every UI string comes from `client/messages/en/blast.json`. — source: `client/CLAUDE.md` Conventions
- C15 New UI lives in `_components/<Name>/` with a colocated test. Pure logic goes in `helpers.ts`, outside components. — source: `client/CLAUDE.md`; `frontend-ui-architecture`
- C16 `client/src/vendor/**` is not edited directly. Contract edits start in `server/src/vendor/shared` and are mirrored. — source: `client/CLAUDE.md` Do not touch
- C17 Client tests use `fireEvent` + `vi.mock('@/lib/hooks/…')`. Do not add MSW or `userEvent`. — source: `client/INSIGHTS.md` → "react-testing-library skill assumes MSW…"
- C18 `@devdigest/ui` `Toggle`/`Textarea` drop `aria-*`. Use plain `<button aria-pressed>` / `aria-expanded`. — source: `client/INSIGHTS.md` → "`@devdigest/ui` `Textarea` and `Toggle` drop `aria-*`"
- C19 `mcp/` uses zod 4 and must not import `@devdigest/shared`. API shapes are re-declared in `mcp/src/adapters/schemas.ts` + `mcp/src/domain/types.ts` and checked with `safeParse`. — source: `mcp/CLAUDE.md` Gotchas; `/INSIGHTS.md` → "M4 `mcp/` is a fifth package with its own zod 4"
- C20 MCP layers: tools → application → ports → domain. `application/` and `domain/` never import the SDK or `adapters/`. — source: `mcp/CLAUDE.md` Conventions; `mcp/test/surface.test.ts:83-92`
- C21 MCP failures are `isError` results with forward-leading text. Read annotations are `readOnlyHint:true, idempotentHint:true, openWorldHint:false`. Descriptions are ≤3 sentences and ≤400 chars. Instructions are ≤500 chars. One result is ≤24 000 chars. — source: `specs/plans/m4-devdigest-mcp.md` C9, C10, C12, C13; `mcp/test/surface.test.ts:25-50`
- C22 Do not name forbidden strings (`@devdigest/shared`, `process.env`, `adapters/`) in `mcp/src` comments. — source: `mcp/INSIGHTS.md` → "Do not name forbidden strings…"
- C23 stdout is JSON-RPC only in `mcp/src`. Rebuild `mcp/dist` after edits. — source: `mcp/CLAUDE.md` Gotchas
- C24 npm in `mcp/`, `e2e/`, `reviewer-core/`. pnpm in `server/`, `client/`. No relative imports across packages. — source: `/CLAUDE.md` Map, Gotchas
- C25 e2e flows are deterministic, on seeded data, with no LLM. — source: `e2e/CLAUDE.md` Gotchas
- C26 Agents never commit, push, apply migrations, or run `/pr-self-review`. `gh pr create` is gated by the hook. — source: `/CLAUDE.md` Do not touch, Gotchas
- C27 The `implementer` does not edit `.claude/**`. This plan needs **no** `routing.md` change, because no new package is added. — source: `/INSIGHTS.md` → "A new top-level package must be added to the pr-self-review routing table"
- C28 E-messages and descriptions are pinned by tests. Edit text and tests together. — source: `mcp/CLAUDE.md` Gotchas

### Reuse
- `server/src/modules/smart-diff/{types,repository,service,routes}.ts`: copy the shape: store port + `pullExists`-style lookup + `NotFoundError` + one-line route.
- `server/src/modules/intent/types.ts:88-91` (`IntentLogger`) and `intent/routes.ts:34` (`req.log` passed into the service): logger port for the P2 log line.
- `server/src/modules/repo-intel/service.ts:315-392` (`tryPersistentBlast`): already reads only Postgres (symbols, resolved references joined to `file_rank`, `file_facts`), so it is the "no reparse" path. Fix D1 and D2 here; do not rewrite it.
- `server/src/adapters/github/octokit.ts:366-401` (`listClosingIssues`): `withRetry(withTimeout(octokit.graphql(...)))` template for the new GraphQL method.
- `server/src/modules/intent/service.ts:278-288`: pattern for `await deps.github()` failing with `ConfigError` → degrade instead of 5xx.
- `server/test/smart-diff.it.test.ts:1-60`: `startPg` + `seed` + `buildApp({config, db, overrides})` + `app.inject` template.
- `server/test/repo-intel-facade-degraded.test.ts:17-40`: patch `svc.repo` with a stub. Use it for facade unit tests (no Docker).
- `client/src/lib/hooks/smart-diff.ts`: hook + key factory template. `client/src/lib/hooks/repo-intel.ts:42-50` `useResyncRepoIntel`: reuse as is.
- `client/src/app/.../IntentCard/IntentCard.tsx`: card, `Badge` and `SectionLabel` usage on the same tab. `FindingCard.tsx:47-48`: `githubBlobUrl` usage.
- `client/src/app/.../DiffTab/DiffTab.test.tsx:1-30`: test template (`vi.mock` hooks, `NextIntlClientProvider` with imported JSON).
- `mcp/src/application/get-findings.ts` + `mcp/src/tools/get-findings.ts`: use case + thin tool + `structuredResult` + `capResult` pattern. Use `resolveTarget` (`mcp/src/application/deps.ts`) for repo/pr → `prId`.
- `server/test/mcp-bridge.it.test.ts`: real-API bridge test to extend for "MCP returns the same map as the UI".

### Mapping algorithm (`server/src/modules/blast/mapping.ts`, pure)
`toBlastRadius(result: BlastResult, ctx: { indexedSha: string | null; limits: { maxCallersPerSymbol: number; bfsDepth: number } }): BlastRadius`
1. **changed_symbols**: `result.changedSymbols` → `{name, file, kind}`, deduped by `name|file`, in input order. Build `declFilesByName: Map<name, Set<file>>`.
2. **Self-exclusion (P2).** Drop every caller `c` where `declFilesByName.get(c.viaSymbol)?.has(c.file)`. This is defence in depth: the SQL resolves `decl_file` through import edges only (`repository.ts:400-424`).
3. **Group** the remaining callers by `viaSymbol` (a Map keeps insertion order). Within a group:
   - dedupe by `file|symbol` and keep the highest-rank row;
   - sort by `rank` desc, then `file` asc, then `line` asc;
   - cap at `limits.maxCallersPerSymbol` (the facade also caps).
4. **Per caller:** `{ name: c.symbol, file, line, endpoints: uniqSorted(facts[file]?.endpoints ?? []), crons: uniqSorted(facts[file]?.crons ?? []) }`, where `facts = result.factsByFile ?? {}`. **Crons are told apart from endpoints only by the source column** (`file_facts.crons` vs `file_facts.endpoints`). Strings are never parsed or reclassified.
5. **Per group:** `endpoints_affected` = sorted union of its callers' endpoints, and `crons_affected` = sorted union of its callers' crons. Dedupe with a Set.
6. Only groups with ≥1 caller go into `downstream`. **Rank sort (P3):** group rank = max caller rank. Sort `downstream` by rank desc, then `callers.length` desc, then `symbol` asc.
7. **stats:**
   - `symbols = changed_symbols.length`
   - `callers = Σ group.callers.length`
   - `endpoints = |∪ endpoints_affected|`
   - `crons = |∪ crons_affected|`
   - The UI never recounts.
8. `degraded = result.degraded ?? false`. `reason = degraded ? (result.reason ?? 'no_data') : null`. `indexed_sha = ctx.indexedSha`. `limits = { max_callers_per_symbol, bfs_depth }` from ctx.
9. **summary** (`buildSummary`, deterministic English, no LLM; `pl(n, w)` = `${n} ${w}` + `s` unless n===1):
   - stats.symbols===0 → `"No symbols declared in the changed files."`
   - downstream empty → `"${pl(s,'changed symbol')}, no downstream callers found."`
   - otherwise → `"${pl(s,'changed symbol')} · ${pl(c,'caller')} · ${pl(e,'endpoint')} · ${pl(k,'cron')}"`
   - when degraded, append `" Index degraded: ${reason}."`

`emptyBlast(reason: BlastDegradedReason | null, limits)` returns empty arrays, zero stats, `degraded = reason !== null`, `indexed_sha: null`. Its summary for a degraded empty result is `"Blast radius unavailable: ${reason}."`.

**BlastService.get(workspaceId, prId, log?)** (application):
1. `pull = store.getPull(ws, prId)`. If null → `NotFoundError('Pull request not found')`.
2. `files = store.listChangedFiles(prId)`.
3. `!repoIntelEnabled` → log, then `emptyBlast('flag_off')`.
4. `state = repoIntel.getIndexState(pull.repoId)`. If the status is not `full`/`partial` → log, then `emptyBlast(state.degradedReason ?? 'no_data')`.
5. `files.length === 0` → `emptyBlast(null)` (not degraded).
6. `result = repoIntel.getBlastRadius(pull.repoId, files)` (**exactly one call**).
7. Return `toBlastRadius(result, { indexedSha: state.lastIndexedSha || null, limits })`.
8. Log after step 6 (P2):

```
log.info({ prId, repoId, source: 'repo-intel-index', indexStatus, indexedSha, changedFiles, symbols, callers, durationMs }, 'blast radius: read precomputed repo-intel index (no reparse)')
```

For the degraded early returns, log the same message key with `source: 'none', reason`.

### Steps
| # | Module | Files (C create / M modify) | Change | Skills to apply | Constraints | Tests (add / update) |
|---|---|---|---|---|---|---|
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/brief.ts` · M `client/src/vendor/shared/contracts/brief.ts` · M `server/src/vendor/shared/contracts/review-api.ts` · M `client/src/vendor/shared/contracts/review-api.ts` · M `server/src/vendor/shared/adapters.ts` · M `client/src/vendor/shared/adapters.ts` | **brief.ts:** add `BlastDegradedReason = z.enum(['flag_off','index_failed','index_partial','repo_too_large','no_data'])`. `BlastCaller` += `endpoints: z.array(z.string())`, `crons: z.array(z.string())`. Add `BlastStats` `{symbols,callers,endpoints,crons: int ≥0}` and `BlastLimits` `{max_callers_per_symbol, bfs_depth: int >0}`. `BlastRadius` += `stats`, `degraded: z.boolean()`, `reason: BlastDegradedReason.nullable()`, `indexed_sha: z.string().nullable()`, `limits`. Export schema + `z.infer` type for each.<br>**review-api.ts:** `PriorPrsUnavailableReason = z.enum(['github_not_configured','github_error'])`, `PriorPrsResponse = PrHistory.extend({ unavailable_reason: PriorPrsUnavailableReason.nullable() })`.<br>**adapters.ts:** add `GitHubClient.listPullsTouchingFiles(repo: RepoRef, files: string[], opts: { commitsPerFile: number }): Promise<PullTouchingFiles[]>` with `PullTouchingFiles = { number; title; mergedAt: string \| null; author: string; files: string[] }`.<br>Apply the identical edit to both copies. | zod, typescript-expert, security | C7, C16 | Covered by Steps 4/5 it-tests (route response schema). No standalone test. |
| 2 | server | M `server/src/modules/repo-intel/service.ts` (`tryPersistentBlast` only) | **D1:** replace `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` (`:386`) with a per-`viaSymbol` cap (counter map over the rank-sorted list). Compute `factsByFile`/`impactedEndpoints` from the kept callers' files. **D2:** when `state.status === 'partial'` return `degraded: true, reason: 'index_partial'` (both returns, `:338` and `:389`). Do **not** change the ripgrep fallback (D3) or `repository.ts:215-218`. | onion-architecture, security | C1, C6 | **C** `server/test/repo-intel-blast-persistent.test.ts` (no Docker; patch `svc.repo` as in `repo-intel-facade-degraded.test.ts`): (a) 25 callers of A + 3 of B → 20 + 3; (b) `partial` state → `degraded:true, reason:'index_partial'`; (c) `full` → `degraded:false`. Existing `repo-intel-facade-degraded.test.ts` must still pass. |
| 3 | server | C `server/src/modules/blast/constants.ts` · C `server/src/modules/blast/types.ts` · C `server/src/modules/blast/mapping.ts` · C `server/src/modules/blast/history.ts` | **constants.ts:** `MAX_PRIOR_PRS=10`, `MAX_HISTORY_FILES=10`, `HISTORY_COMMITS_PER_FILE=10`, `PRIOR_PRS_TTL_MS=600_000`, `PRIOR_PRS_CACHE_MAX=200`.<br>**types.ts** (ports):<br>• `BlastStore { getPull(ws, prId): {id, repoId, number, headSha} \| null; listChangedFiles(prId): string[]; getRepo(repoId): {owner, name} \| null }`<br>• `BlastRepoIntel = Pick<RepoIntel,'getBlastRadius'\|'getIndexState'>`<br>• `BlastLogger {info, warn}`<br>• `BlastLimits`<br>• `BlastDeps`, `PriorPrsDeps` (`store`, `github: () => Promise<GitHubClient>`, `now`, `log?`)<br>**mapping.ts:** algorithm above (`toBlastRadius`, `buildSummary`, `emptyBlast`).<br>**history.ts:** `toPrHistory(raw, currentNumber, max)`: drop `mergedAt === null` and `number === currentNumber`; dedupe by number and union `files`; sort `merged_at` desc; cap; `notes: ''`. | onion-architecture, security | C1, C5, C6 | **C** `server/test/blast-mapping.test.ts`:<br>• flat → grouped downstream (P2 unit test);<br>• declaring file never in its own callers;<br>• crons kept separate from endpoints;<br>• endpoint/cron dedupe;<br>• rank sort of symbols;<br>• per-symbol cap;<br>• summary strings (all 4 forms);<br>• `degraded`/`reason` pass-through.<br>**C** `server/test/blast-history.test.ts`: excludes the current PR and unmerged PRs, dedupes, sorts, caps. |
| 4 | server | C `server/src/modules/blast/service.ts` · C `server/src/modules/blast/repository.ts` · C `server/src/modules/blast/routes.ts` · M `server/src/modules/index.ts` · M `server/src/platform/container.ts` | **BlastService** per the flow above. **PriorPrsService.get(ws, prId, log?)**:<br>• pull → 404; repo → 404;<br>• files = first `MAX_HISTORY_FILES` changed files;<br>• cache key `${repoId}:${headSha}`; TTL via injected `now`; evict the oldest past `PRIOR_PRS_CACHE_MAX`; only successes are cached;<br>• `deps.github()` throws `ConfigError` → `{history:[], unavailable_reason:'github_not_configured'}`;<br>• any other error → `log.warn({prId, code}, …)` → `'github_error'`. Never a 5xx for GitHub failures.<br>**BlastRepository implements BlastStore** (Drizzle on `pullRequests` with a workspace guard, `prFiles`, `repos`).<br>**routes.ts:**<br>• `GET /pulls/:id/blast` `{params: IdParams, response:{200: BlastRadius}}` → `c.blastService.get(workspaceId, id, req.log)`<br>• `GET /pulls/:id/prior-prs` `{response:{200: PriorPrsResponse}}`, `config.rateLimit {max: 30, timeWindow:'1 minute'}`<br>Register `blast` in `modules/index.ts`.<br>**Container:** getters `blastService` / `priorPrsService` with `new BlastRepository(this.db)`, `repoIntel: this.repoIntel`, `repoIntelEnabled: this.config.repoIntelEnabled`, `limits: {MAX_CALLERS_PER_SYMBOL, BFS_DEPTH}` (imported **here** from `repo-intel/constants.ts`), `github: () => this.github()`, `now: Date.now`. | onion-architecture, fastify-best-practices (routes.ts, container.ts, index.ts), drizzle-orm-patterns (repository.ts), security | C1–C5, C8 | **C** `server/test/blast-service.test.ts` (fake store, fake `repoIntel`, spy logger, no Docker):<br>• `getBlastRadius` called exactly once;<br>• the fake exposes only the two methods (proves no reparse surface);<br>• log called with `source:'repo-intel-index'`;<br>• flag off → `flag_off`, `getBlastRadius` not called;<br>• no index → `no_data`, not called;<br>• unknown PR → `NotFoundError`.<br>**C** `server/test/prior-prs-service.test.ts`: `ConfigError` → `github_not_configured`; throw → `github_error`; cache hit within TTL (fake `now`, GitHub called once). |
| 5 | server | M `server/src/adapters/github/octokit.ts` · M `server/src/adapters/mocks.ts` | **Octokit:** `listPullsTouchingFiles` = **one** GraphQL query: `repository(owner,name){ defaultBranchRef{ target{ ... on Commit { f0: history(path:$p0, first:$n){ nodes{ associatedPullRequests(first:3){ nodes{ number title mergedAt author{login} } } } } … } } } }`. Aliases `fN` are built from the index; **paths go only as variables `$pN`**, never interpolated. Wrap in `withRetry(withTimeout(...))`. Map to `PullTouchingFiles` (union `files` per PR).<br>**Mock:** `MockGitHubOptions.priorPulls?: PullTouchingFiles[]`, `priorPullsError?: Error`. | onion-architecture, security | C8 | Covered via mock in Step 6 it-test. No live-GitHub test. |
| 6 | server | C `server/src/db/seed-blast-demo.ts` · M `server/src/db/seed.ts` · C `server/test/blast.it.test.ts` | **seedBlastDemo(db, repoId)**, insert-only, guarded by "no `repo_index_state` row for repoId":<br>• `repo_index_state` `{status:'full', lastIndexedSha:'9f8e7d6c5b4a', indexerVersion: INDEXER_VERSION, filesIndexed: 6}`<br>• `symbols` in `src/middleware/ratelimit.ts`: `rateLimit` (line 12), `bucketKey` (line 48), exported<br>• caller enclosing symbols: `publicRouter` (`src/api/public/items.ts` 5–40), `healthCheck` (`src/api/public/health.ts` 3–20), `buildServer` (`src/server.ts` 60–120), `resetBuckets` (`src/jobs/reset-buckets.ts` 1–30)<br>• `references` with `declFile='src/middleware/ratelimit.ts'`: `rateLimit` ← items:23, health:11, server:88; `bucketKey` ← items:30, reset-buckets:14<br>• `file_rank` **only for the 4 caller files** (none for PR #482's changed files, so the run-executor "high blast risk" note stays unchanged)<br>• `file_facts`: items → `['GET /api/public/items']`; health → `['GET /api/public/health']`; reset-buckets → crons `['0 * * * *']`<br>Call it from `seed.ts` after the PR #482 block.<br>**it-test:**<br>• seeded PR #482 → 200; `BlastRadius.safeParse` ok; `stats` = `{symbols:2, callers:5, endpoints:2, crons:1}`; `rateLimit` first with ≥2 callers and ≥1 endpoint;<br>• insert a self-reference (`fromPath = declFile = ratelimit.ts`) → never among callers;<br>• set status `partial` → `degraded:true, reason:'index_partial'`;<br>• `repoIntelEnabled:false` config → `flag_off`;<br>• random uuid → 404 `not_found`;<br>• PR #483 (no symbols) → empty downstream, not degraded;<br>• `prior-prs` with `MockGitHubClient({priorPulls})` → excludes #482, sorted; with `priorPullsError` → 200 `github_error`. | drizzle-orm-patterns, onion-architecture, security (seed files); test: drizzle-orm-patterns (content `from 'drizzle-orm'`) | C9, C10, C12 | **C** `server/test/blast.it.test.ts`. Run the **full** `.it.test` lane, because `seed()` is shared by every it-test. |
| 7 | client | C `client/src/lib/hooks/blast.ts` · M `client/src/lib/hooks/index.ts` | `blastKey(prId) = ['blast', prId]`. `useBlastRadius(prId, { pollWhileSha?: string \| null })` → `api.get<BlastRadius>('/pulls/${prId}/blast')`. `refetchInterval`: 3000 while `pollWhileSha !== undefined && data?.indexed_sha === pollWhileSha && dataUpdateCount < 40`, else `false`. `priorPrsKey`, `usePriorPrs(prId)` → `api.get<PriorPrsResponse>`, `staleTime: 600_000`. Export from the hooks index (existing convention). | frontend-ui-architecture, react-best-practices, next-best-practices ('use client'), security | C13 | Exercised through Step 8 component test (mocked). |
| 8 | client | C `client/src/app/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/{BlastRadiusCard.tsx, BlastStats.tsx, BlastTree.tsx, BlastGraph.tsx, PriorPrs.tsx, helpers.ts, constants.ts, styles.ts, index.ts, BlastRadiusCard.test.tsx, helpers.test.ts}` · M `client/messages/en/blast.json` | **BlastRadiusCard** `{prId, repoId, repoFullName, headSha}` handles loading (`Skeleton`), error (text + Retry), header `SectionLabel` (`t('title')`), `BlastStats`, degraded `Badge` (warn) with `t('degraded.reason.<reason>')`, and a **Resync** `Button`. Resync is shown for `index_partial \| index_failed \| no_data`; it calls `useResyncRepoIntel(repoId)` and on success sets local `pollWhileSha = data.indexed_sha`. The card also renders the Tree/Graph toggle (local state, `role="group"` + 2 `<button aria-pressed>`), body, and `PriorPrs`.<br>**BlastStats:** 4 stats with icons Code / CornerDownRight / Globe / Clock and ICU plurals from `stats` (no client recount).<br>**BlastTree:** one row per `downstream` item in server order:<br>• `<button aria-expanded>` (first expanded) with `symbol()` and the count; `callerCountCapped` when `callers.length >= limits.max_callers_per_symbol`;<br>• children `↳ <MonoLink href={githubBlobUrl(repoFullName, indexed_sha ?? headSha, file, line)}>{file}:{line}</MonoLink>` (plain text when `repoFullName` is null);<br>• endpoint chips (Globe, accent colors), then **separate** cron chips (Clock, `--warn`/`--warn-bg`).<br>Empty states: `changed_symbols` empty → `noSymbols`; `downstream` empty → `noDownstream {count}`.<br>**BlastGraph:** `<svg role="img" aria-label={t('graph.ariaLabel')}>`, 3 columns from `layoutBlastGraph`; edges are cubic-Bezier `<path>`; legend uses `graph.legend.*`; `graph.empty` when there are no callers.<br>**PriorPrs:** collapsible `<button aria-expanded>` with a count badge. Items: `#n title` (`githubPrUrl`), author, merged date, overlap count. `unavailable_reason` → `prior.unavailable.<reason>`.<br>**helpers.ts (pure):** `layoutBlastGraph(blast, geometry)` → `{nodes:{id,col,label,x,y}[], edges:{from,to,d}[], width, height}`. Callers are deduped by `file\|name`; endpoints and crons by string; edges symbol→caller and caller→endpoint/cron. Also `reasonKey`, `showResync`.<br>**constants.ts:** graph geometry only (column x, node w/h, gaps). **No** 20 or 2 here.<br>**blast.json:** keep existing keys and add:<br>• `title`; `stat.*` as ICU plurals; `view.label`; `view.tree "Tree"`; `view.graph "Graph"`;<br>• `callerCount` as plural; `callerCountCapped`; `noSymbols`; `error`; `retry`;<br>• `degraded.badge`; `degraded.reason.{flag_off,index_failed,index_partial,repo_too_large,no_data}`;<br>• `resync`, `resyncing`, `resyncFailed`; `expand`; `collapse`;<br>• `graph.legend.{changed,callers,endpoints,crons}`;<br>• `prior.{title,empty,item,meta,overlap,unavailable.github_not_configured,unavailable.github_error}`. | frontend-ui-architecture, react-best-practices, next-best-practices; tests + react-testing-library | C13–C15, C17, C18 | **C** `BlastRadiusCard.test.tsx` (mocks `@/lib/hooks/blast` and `@/lib/hooks/repo-intel`; provider messages `blast.json`):<br>• stats row text;<br>• symbol rows in given order; expand/collapse toggles the caller list;<br>• caller link `href === 'https://github.com/acme/payments-api/blob/<indexed_sha>/src/api/public/items.ts#L23'`;<br>• cron chip rendered apart from endpoint chips;<br>• no-callers text;<br>• partial → badge text + Resync click calls `mutate`;<br>• Graph toggle renders `role="img"` + legend;<br>• prior PRs count + expand;<br>• `capped` label at the limit.<br>**C** `helpers.test.ts`: `layoutBlastGraph` node/edge counts + caller dedupe. |
| 9 | client | M `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx` · M `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` | OverviewTab gets new props `repoId`, `repoFullName`, `headSha` and renders `<BlastRadiusCard …/>` after `IntentCard`, before the description. `page.tsx:146` passes `repoId`, `repoFullName`, `pr.head_sha`. | frontend-ui-architecture, react-best-practices, next-best-practices | C13, C15 | Grep: no existing test renders OverviewTab (checked). Covered by Step 8 + e2e Step 12. |
| 10 | mcp | M `mcp/src/domain/types.ts` · M `mcp/src/adapters/schemas.ts` · M `mcp/src/ports.ts` · M `mcp/src/adapters/http-api.ts` · C `mcp/src/domain/blast.ts` · M `mcp/src/domain/messages.ts` | **types:** `BlastMap` mirrors the Step 1 fields the tool returns. **schemas:** `BlastRadiusSchema: z.ZodType<BlastMap>` (zod 4). **port:** `getBlast(prId, o)`. **http-api:** `GET /pulls/${enc(prId)}/blast` through `request(..., BlastRadiusSchema)`. **domain/blast.ts (pure):** `toBlastOut(map)` and `capBlast(out, measure, RESULT_CAP_CHARS)` (drop `downstream` from the end = lowest rank, set `omitted` + `blastTruncationHint`). `formatBlastText(out, repo, pr)` produces: line 1 = `summary`; per symbol `- rateLimit (3 callers): src/api/public/items.ts:23 publicRouter, …; endpoints: GET /api/public/items; crons: 0 * * * *`; then a degraded line. **messages:** remove the stub E13; add `blastDegradedHint(reason)` ("…index is <reason>; resync the repo in the DevDigest UI (Repo → Re-analyze) or wait for indexing, then retry") and `blastTruncationHint(shown,total)`. Update the header comment "E1–E13". | typescript-expert, security, zod (files with `from 'zod'`) | C19–C23, C28 | **C** `mcp/test/blast.test.ts` (pure format/cap/hint). **M** `mcp/test/http-api.test.ts`: `getBlast` ok + bad shape → E9. **M** `mcp/test/helpers/fake-port.ts`: `blast` fixture + `getBlast`. |
| 11 | mcp | C `mcp/src/application/get-blast-radius.ts` · M `mcp/src/tools/get-blast-radius.ts` · M `mcp/src/tools/outputs.ts` · M `mcp/src/server.ts` · M `mcp/src/instructions.ts` (only if ≤500 chars) | **Use case:** `resolveTarget` (unknown repo → E2, unknown PR → E3) → `port.getBlast` → `apiFailureMessage` on error → cap → `ok`. **Tool:** title `"Get PR blast radius"`. Description (3 sentences, ≤400): "Return what a pull request can break: symbols declared in its changed files, their callers as file:line, and the HTTP endpoints and cron jobs those callers reach. Read-only and no LLM: it reads the repo index DevDigest built at clone time. Call it before reviewing or changing shared code." Input `{repo: RepoArg, pr: PrArg}` (unchanged contract). Add `outputSchema` (`BlastOutSchema` in `outputs.ts`), `READ_ANNOTATIONS`, `structuredResult(out, formatBlastText(...))`. Wire `makeGetBlastRadiusHandler(deps)` in `server.ts`. | typescript-expert, security, zod | C19–C23, C28 | **M** `mcp/test/tools.test.ts`: replace the stub block with happy path + E3 + API failure. **M** `mcp/test/inmemory.test.ts:57-60`: replace with an in-memory call returning `structuredContent.downstream`. **M** `mcp/test/surface.test.ts:60-64`: the outputSchema list becomes `['get_blast_radius','get_findings','run_agent_on_pr']`; the annotations test is unchanged. **M** `server/test/mcp-bridge.it.test.ts`: call `get_blast_radius(acme/payments-api, 482)` and assert `structuredContent.downstream` deep-equals `GET /pulls/:id/blast` `.downstream` (same map as the UI). |
| 12 | e2e | C `e2e/specs/09-blast-radius.flow.json` | Open the app → PR list → "Add rate limiting…" → `/pulls/482` → networkidle. Then wait for text "rateLimit", "src/api/public/items.ts:23", "GET /api/public/items", "0 * * * *"; click the `Graph` button; wait for the legend text "endpoints affected". | — (no glob/trigger; correctness applies to ts only) | C25 | The flow itself (`./scripts/e2e.sh`). |
| 13 | docs (implementer) | M `mcp/README.md` (tool table row), M `mcp/CLAUDE.md` (Map: `application/get-blast-radius.ts`; remove "stub" wording), M `/README.md:86` (M4 row: Blast Radius shipped), M `server/src/modules/repo-intel/README.md` (facade bullet: per-symbol cap + `index_partial`), M `client/README.md` (route map: Overview uses `/pulls/:id/blast`, `/pulls/:id/prior-prs`), M `server/README.md` API map | Text only. | — (`*.md` excluded) | C22 | — |
| 14 | docs (doc-writer, after verification) | C `docs/features/blast-radius.md` · M `docs/features/M4-devdigest-mcp.md:20,175` | Behaviour as built, with a Mermaid flow (PR → pr_files → index-state gate → facade persistent read → mapping → UI/MCP). | (doc-writer preloads mermaid-diagram) | — | — |

### Skill rules per step
- Step 1 · zod:
  - Use `z.enum` for the fixed reason sets (`schema-use-enums`).
  - Use `.nullable()`, not `.optional()`, for `reason`/`indexed_sha`/`unavailable_reason`, because the server always sends the key (`object-optional-vs-nullable`, `schema-avoid-optional-abuse`).
  - Export schema + `z.infer` type for each (`type-export-schemas-and-types`).
  - Build `PriorPrsResponse` with `.extend` (`object-extend-for-composition`).
- Step 1 · typescript-expert: no `any`. The server `DegradedReason` union must stay assignable to `BlastDegradedReason` (the mapping assigns it directly, so a divergence fails typecheck).
- Steps 2–6 · onion-architecture:
  - Routes import no `drizzle-orm`, `db/*` or `adapters/*`.
  - Services take interfaces (`BlastStore`, `BlastRepoIntel`, `() => Promise<GitHubClient>`), never `Container`, and never `new …Repository(` inside a service.
  - `*Row` types do not leave `repository.ts`.
  - `mapping.ts`/`history.ts` import only contracts and `repo-intel/types.ts` types.
  - Run the pre-finish greps: `grep -lE "drizzle-orm|db/schema|db/client" server/src/modules/blast/{routes,service,mapping,history}.ts` returns empty; `grep -l "from 'fastify'" server/src/modules/blast/{service,repository,mapping,history}.ts` returns empty.
- Step 4 · fastify-best-practices: schema-first route (params + response). Per-route `config.rateLimit` for the GitHub-backed route. Use `req.log` (pino) for structured logs, never `console`.
- Step 4/6 · drizzle-orm-patterns: parameterised `inArray`/`eq` queries. Workspace guard in `getPull` (`and(eq(workspaceId), eq(id))`). Seed inserts batched; existence guard before inserting.
- Steps 4–5 · security:
  - Tenancy check on both routes (workspace-scoped `getPull`).
  - GraphQL paths only as variables.
  - No token or path lists in logs (only `prId`, counts, error code).
  - The cache is bounded (`PRIOR_PRS_CACHE_MAX`) and keyed by repo+sha (no cross-workspace leak, because the route resolves the workspace first).
- Steps 7–9 · frontend-ui-architecture:
  - The component lives at the narrowest scope (route `_components/`).
  - No `fetch` in components.
  - Rules (resync visibility, capped label, layout) go in `helpers.ts` as pure functions.
  - Geometry constants go in folder `constants.ts`.
  - Follow the existing `index.ts` re-export per component folder (repo convention, principle 6).
- Steps 7–9 · react-best-practices:
  - Derive, don't store: `expanded` is a `Set` in state, while the view and stats are derived.
  - The poll flag is derived from `pollWhileSha` vs `data.indexed_sha`, with no `useEffect` sync.
  - Keys are `symbol`, `${file}:${line}` and endpoint strings, never the index.
  - No `{count && …}`.
  - Components stay ≤200 lines (hence the split into Stats/Tree/Graph/PriorPrs).
- Step 8 · react-testing-library: query by role/text (`getByRole('button', {name: /rateLimit/})`, `getByRole('link', {name: 'src/api/public/items.ts:23'})`, `getByRole('img', {name})`). Use `fireEvent` (C17). Pass providers via `render(ui, { wrapper })` if the test rerenders (`client/INSIGHTS.md` → "RTL `rerender(ui)` drops providers").
- Step 8 · next-best-practices: `'use client'` only on interactive files (card, tree, graph, prior PRs). Hooks file is `'use client'` like its siblings.
- Steps 10–11 · zod (mcp, zod 4): every response goes through `safeParse` via `request(..., BlastRadiusSchema)`. A failure maps to E9 (`parse-never-trust-json`).
- Steps 10–11 · typescript-expert: `BlastRadiusSchema: z.ZodType<BlastMap>`, so drift between type and schema fails typecheck. `satisfies ToolDef`.
- Steps 10–11 · security: no `process.env` outside `config.ts`/`index.ts`. The API base URL never comes from tool args. Logs carry only route, status and code.

### Contract changes
- `BlastRadius`, `BlastCaller` (+ new `BlastDegradedReason`, `BlastStats`, `BlastLimits`) in `contracts/brief.ts`, **both copies**. Consumers: new `GET /pulls/:id/blast` route, client `useBlastRadius`/`BlastRadiusCard`, `PrBrief.blast` (type-only, no producer). The `mcp/` mirror is hand-written (Step 10), not imported.
- `PriorPrsUnavailableReason`, `PriorPrsResponse` in `contracts/review-api.ts`, **both copies**. Consumers: `GET /pulls/:id/prior-prs`, client `usePriorPrs`.
- `GitHubClient.listPullsTouchingFiles` + `PullTouchingFiles` in `adapters.ts`, **both copies**. Implementers: `OctokitGitHubClient`, `MockGitHubClient`. `server/test/settings-test-connection.test.ts:71` casts `as unknown as GitHubClient`, so it is unaffected.
- After the edit, `diff -r server/src/vendor/shared client/src/vendor/shared` must be empty. Typecheck server, client and reviewer-core.

### Migrations
- Needed: **no**. All tables used (`repo_index_state`, `symbols`, `references`, `file_rank`, `file_facts`, `pull_requests`, `pr_files`, `repos`) exist. The seed change writes rows only. ⚠ Running `./scripts/dev.sh` (which migrates) to see the demo locally still needs user approval. `pnpm db:seed` alone does not migrate.

### Verification (run in this order)
1. `diff -r server/src/vendor/shared client/src/vendor/shared`: empty output, which proves C7.
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`: server types and unit tests (mapping, history, service, facade).
3. `cd reviewer-core && npm run typecheck`: alias dependent of `server/src/vendor/shared` still compiles.
4. `cd client && pnpm typecheck && pnpm test`: hook, card, helpers and the contract mirror.
5. `cd mcp && npm run typecheck && npm test && npm run build`: tool, use case, adapter, surface rules. Rebuilds `dist/` for the bridge test.
6. `cd server && pnpm exec vitest run .it.test` (Docker): `blast.it.test.ts`, the extended `mcp-bridge.it.test.ts`, and **every** other it-test still green after the seed change.
7. `./scripts/e2e.sh`: flow `09-blast-radius` plus all existing flows (the seed now marks the demo repo indexed).
8. Architecture greps (onion pre-finish): `grep -lE "drizzle-orm|db/schema|db/client" server/src/modules/blast/routes.ts server/src/modules/blast/service.ts server/src/modules/blast/mapping.ts server/src/modules/blast/history.ts` → empty. `grep -rn "MAX_CALLERS_PER_SYMBOL\|\b20\b" client/src/app/repos/\[repoId\]/pulls/\[number\]/_components/BlastRadiusCard/` → no limit literal.
9. (Optional, manual) `npx @modelcontextprotocol/inspector --cli node mcp/dist/index.js --method tools/call --tool-name get_blast_radius --tool-arg repo=acme/payments-api pr=482` against a running, seeded API (`mcp/INSIGHTS.md` → Inspector CLI).

### Acceptance criteria (definition of done)
- AC1 The Overview tab renders a "Blast radius" block. Checked by: `BlastRadiusCard.test.tsx` "renders title and stats"; e2e `09-blast-radius` waits for "rateLimit".
- AC2 The summary row shows # symbols, # callers, # endpoints, # crons from `stats`. Checked by: `BlastRadiusCard.test.tsx` stats test; `blast.it.test.ts` asserts `stats = {2,5,2,1}` on seeded #482.
- AC3 Under each symbol, callers appear as `file:line`, followed by its endpoints. Checked by: `BlastRadiusCard.test.tsx` tree test; e2e waits for `src/api/public/items.ts:23` and `GET /api/public/items`.
- AC4 Seeded PR #482 (shared helper `ratelimit.ts`) shows ≥2 real callers and ≥1 HTTP endpoint. Checked by: `blast.it.test.ts` "seeded PR #482"; e2e flow 09.
- AC5 A caller link opens exactly that line on GitHub: `href = https://github.com/<repo>/blob/<indexed_sha>/<file>#L<line>`. Checked by: `BlastRadiusCard.test.tsx` link `href` assertion.
- AC6 No callers shows clear text. A partial index shows a separate badge with the reason. Checked by: `BlastRadiusCard.test.tsx` "no downstream" + "partial badge"; `blast.it.test.ts` `partial → index_partial`.
- AC7 `get_blast_radius` returns the same map as the UI. Checked by: `mcp-bridge.it.test.ts` deep-equal of `downstream`; `mcp/test/tools.test.ts`.
- AC8 The request logs a read of the ready index, not a reparse. Checked by: `blast-service.test.ts` spy logger (`source:'repo-intel-index'`, message `blast radius: read precomputed repo-intel index (no reparse)`); the fake `repoIntel` has only `getIndexState`/`getBlastRadius`.
- AC9 The route response is validated by the `BlastRadius` contract. Checked by: `server/src/modules/blast/routes.ts` `response: { 200: BlastRadius }`; `blast.it.test.ts` `BlastRadius.safeParse(...).success`.
- AC10 Unit test for flat callers → grouped downstream. Checked by: `server/test/blast-mapping.test.ts`.
- AC11 No LLM in the main scenario. Checked by: `grep -rn "llm\|LLMProvider" server/src/modules/blast/` returns empty; `blast-service.test.ts` uses no LLM dep.
- AC12 The declaring file never appears among its own callers. Checked by: `blast-mapping.test.ts` "excludes declaring file"; `blast.it.test.ts` self-reference row.
- AC13 Limits come from `repo-intel/constants.ts` through the response (`limits`), not from the component. Checked by: Verification 8 grep; `blast-service.test.ts` asserts `limits` equals the injected values; facade cap test in `repo-intel-blast-persistent.test.ts`.
- AC14 `degraded` and `reason` reach the UI. Checked by: `blast.it.test.ts` (`index_partial`, `flag_off`); `BlastRadiusCard.test.tsx` badge text from `degraded.reason.index_partial`.
- AC15 `get_blast_radius` follows the lab rules (read annotations, ≤3 sentences / ≤400 chars, `isError` E2/E3 for an unknown repo/PR, ≤24k chars, no SDK in application/domain). Checked by: `mcp/test/surface.test.ts`, `mcp/test/tools.test.ts`, `mcp/test/blast.test.ts`.
- AC16 Symbols expand and collapse like a tree. Checked by: `BlastRadiusCard.test.tsx` `aria-expanded` toggle.
- AC17 A Tree/Graph toggle exists, and Graph shows 3 columns, curved edges and a legend. Checked by: `BlastRadiusCard.test.tsx` graph test; `helpers.test.ts` layout counts.
- AC18 A collapsible "Prior PRs touching these files" block shows a count from GitHub and degrades gracefully. Checked by: `blast.it.test.ts` prior-prs (mock + error); `prior-prs-service.test.ts`; card test.
- AC19 Crons are shown separately from HTTP endpoints. Checked by: `blast-mapping.test.ts` "crons separate"; card test cron chip.
- AC20 Symbols are sorted by rank. Checked by: `blast-mapping.test.ts` "rank sort".
- AC21 A Resync button appears next to the badge and calls `POST /repos/:id/resync`. Checked by: `BlastRadiusCard.test.tsx` Resync click → `useResyncRepoIntel().mutate` called.
- AC22 All UI strings come from `blast.json`. Checked by: review of `BlastRadiusCard/*.tsx` (no string literals in JSX); tests render with `blast.json` only and log no `MISSING_MESSAGE`.
- AC23 Every verification command in "Verification" exits 0.

### Who does what (for the PR description)
| Phase | Agent | Work |
|---|---|---|
| Plan | planner | This plan |
| Approve | user | Approves or edits this plan, answers the open questions |
| Build | implementer | Steps 1–13, including the tests each step lists. `mcp/` is explicitly in scope by this plan (the implementer description covers server/client "and others when the plan says so") |
| Verify | plan-verifier | Traceability matrix over AC1–AC23 |
| Verify | architecture-reviewer | Onion rings for `modules/blast`, Container wiring, client tiers, mcp layers |
| Gaps | test-writer | Only for test gaps plan-verifier reports |
| Docs | doc-writer | Step 14 |
| Ship | user | `/pr-self-review` (required before `gh pr create`, gate hook), commit, push, PR description listing these roles, demo video |

### Out of scope (other agents or the user)
- Architecture review and security review: separate agents.
- `/pr-self-review`, commit, push, `gh pr create`, the PR description and demo video, applying migrations or running `./scripts/dev.sh`: the user.
- Changing the facade's ripgrep fallback (D3) or `tryGetIndexState` semantics for other consumers.
- Transitive callers, an LLM summary, prior PRs in MCP, a `routing.md` change (none needed).

### Risks / open questions
- R1 **Link sha.** The plan uses `indexed_sha` (the index's default-branch sha, which the line numbers belong to), with `head_sha` as the fallback. PR head is wrong when the base moved after the branch point. Confirm.
- R2 **Depth.** `getBlastRadius` returns **direct** callers only. `BFS_DEPTH` is used by critical paths, not blast. The plan exposes `bfs_depth` in `limits` for display only and does not add transitive callers (that would be new analysis). If depth-2 callers are required, that is a facade feature and a separate plan.
- R3 **Prior PRs via GitHub GraphQL** need a token with Contents + Pull requests read. It costs one GraphQL call per uncached PR view. `history(path:)` covers the default branch only, with ≤10 commits per file × ≤10 files. Without a token the block shows `github_not_configured`. Alternative (no GitHub): the local `pull_requests`/`pr_files` of imported PRs. Confirm GitHub is required.
- R4 **Seed side effects.** Marking `acme/payments-api` as `full`-indexed changes its Indexed badge, and every it-test seeds it. The plan avoids `file_rank` on PR #482's changed files so the review prompt is unchanged. Verification step 6 runs the full it-lane to confirm.
- R5 **Fallback race.** If the index state changes between the gate and the facade call, the facade may take the ripgrep path once (it returns `degraded/no_data`). Acceptable; the log line records `indexStatus`.
- R6 **Same-name symbols** in two changed files are grouped under one `symbol` (the facade keys callers by name only).
- R7 **Cron labels** are raw strings (`0 * * * *` or `job:<kind>`). The screenshot's "reset-rate-buckets (hourly)" naming is not available from the index.
- R8 **Toggle state.** Tree/Graph is kept as local state, not a URL param. Say if it should be shareable (`?blastView=`).
- R9 **MCP C14 change.** `get_blast_radius` gains an `outputSchema`, so the M4 constraint C14 and `surface.test.ts:60` are updated deliberately.
- R10 **MCP instructions** may exceed 500 chars if `get_blast_radius` is added. Add it only if the surface test still passes; otherwise leave it out.
- R11 **mcp scope.** If the `implementer` refuses `mcp/` (its description names server/client/reviewer-core/e2e), the main session executes Steps 10–11.

### Candidate insights (for the caller to record via engineering-insights)
- `repoIntel.getBlastRadius` was half-built: it capped callers globally (`slice(0, MAX_CALLERS_PER_SYMBOL)`), never reported `index_partial`, and fell back to ripgrep + clone reads when no index existed. Consumers that must not reparse should gate on `getIndexState().status ∈ {full, partial}` first. Route: `server/INSIGHTS.md`.
- `BFS_DEPTH` is not applied by blast (critical paths only), and `file_facts` keeps crons and endpoints in separate columns. Route: `server/INSIGHTS.md`.
- The seeded demo repo has no clone, so any repo-intel UI demo needs insert-only seed rows. `file_rank` rows on a PR's changed files would alter the review prompt's "high blast risk" note. Route: `server/INSIGHTS.md` (after verification).

### Decisions confirmed by the user (2026-12-05)
- R1: caller links use `indexed_sha`, falling back to `head_sha`.
- R2: direct callers only; `bfs_depth` is shown for display, no transitive callers.
- R3: Prior PRs come from GitHub GraphQL (DD3 as planned).
