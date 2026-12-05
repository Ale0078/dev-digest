# Development Plan: SPEC-02 PR Brief (M5)

> Written by the `implementation-planner` subagent from `specs/SPEC-02-pr-brief.md` (approved 2026-12-05).
> Status: **approved** (2026-12-05). The user accepted every recommended default: Q1 multi-agent, Q2–Q5 and REC1–REC4
> as listed under Decisions taken.

## Implementation Plan: PR Brief on the PR Overview tab
**Goal:** The user starts a generation. It makes one `risk_brief` structured call over facts the server has already
computed (never the diff code), checks the output against the PR files and blast files, and stores it per PR and head
SHA. The Overview tab shows summary, Intent, Blast radius, Risk areas, Review focus and the input inventory. Focus items
and risk references open Files changed at the file and line.
**Requirements source:** `specs/SPEC-02-pr-brief.md` · **Plan file:** `specs/plans/spec-02-pr-brief.md`
**Execution mode:** multi-agent (Q1, user, 2026-12-05). See Execution.
**Modules touched:** server | client | reviewer-core | shared-contracts (both `vendor/shared` copies)
**Context read:**
- root `CLAUDE.md`, plus `server/`, `client/` and `reviewer-core/` `CLAUDE.md`;
- `INSIGHTS.md` (root, server, client, reviewer-core) and `TESTING.md`;
- `.claude/skills/pr-self-review/references/routing.md`;
- `specs/designs/pr-brief/README.md` and PNGs 01 and 02;
- `specs/plans/spec-01-project-context.md` and `specs/plans/m3-intent-layer.md`;
- the code listed under Reuse.

### Decisions confirmed by the user (2026-12-05)
- Q1: execution mode is multi-agent.
- Q2: a part removed by the 8,000-token budget is recorded with status `truncated` and the reason
  `removed to fit the 8,000-token input budget`. The per-file list, when replaced, gets `truncated` with the reason
  `replaced by role-group totals`.
- Q3: AC-70 formatting uses two formatters local to the brief that print exactly `8.2K→1.3K` and `$0.014`. The shared
  `formatTokens` and `formatCost` stay unchanged.
- Q4: brief actions are native `<button>`s. Tests prove keyboard use by role plus `fireEvent.click`. No new devDependency.
- Q5: the stored brief does not carry an `intent` snapshot (D18: the Intent block shows the live intent).
- REC1–REC4 accepted.

### Requirements
- SPEC-02/AC-1 … AC-79 (AC-73 to AC-79 are process items) and NFR-1 … NFR-9, as written in the spec. No AC is withdrawn.
- How they are verified: NFR-5 is a measurement; AC-32, AC-36, NFR-7 and AC-73 to AC-79 are inspections; all others are
  tests.

### Findings from the requirements review (evidence)
- **Already exists, reuse it:**
  - `PrBrief`, `Risk`, `Risks`, `BlastRadius`, `PrHistory` (`server/src/vendor/shared/contracts/brief.ts:75-158`);
  - the `pr_brief` table (`server/src/db/schema/reviews.ts:74-79`);
  - `risk_brief` with default `openai`/`gpt-4.1` (`contracts/platform.ts:59-63`, `client/src/lib/feature-models.ts:28-34`);
  - `resolveFeatureModel` (`server/src/modules/settings/feature-models.ts:51-57`);
  - `wrapUntrusted` with escaped labels, shipped by SPEC-01 (`reviewer-core/src/prompt.ts:53-59`);
  - `renderIntentBlock` with its STALE label (`reviewer-core/src/intent.ts:167-183`);
  - `classifyFile` (`server/src/modules/smart-diff/classify.ts:14`);
  - `ProjectContextService.forRun`, `orderRunDocs`, `truncateToTokens` (`server/src/modules/project-context/service.ts:158-202`, `helpers.ts:74,92`);
  - `VerdictBanner` (`client/.../_components/VerdictBanner/VerdictBanner.tsx:12-58`);
  - the `brief.json` keys.
- **No blast route:** call `repoIntel.getBlastRadius` (`server/src/modules/repo-intel/service.ts:220`). The ripgrep path
  always returns `degraded: true, reason: 'no_data'`, even when it has data (`service.ts:297-303`). Following OQ-5, a
  result with data counts as `degraded`; a result with no changed symbols, or a throw, counts as `missing`.
- **Linked issues live only in the private `IntentService.gatherIssues`** (`server/src/modules/intent/service.ts:274-306`).
  Issue references come from the URL loop inside `gather` (`:221-236`). The intent module has **no tests at all**
  (`server/test/` holds no intent test). The M3 plan deferred them (`specs/plans/m3-intent-layer.md:5`). See REC1.
- **AC-28 conflict:** `Container.buildLlm` throws `ConfigError('OPENAI_API_KEY is not configured')`, which does not name
  Settings. The brief service must re-throw with a message that names Settings.
- **AC-70 conflict:** `formatTokens(8200,1300)` prints `8k→1.3k`, and `formatCost(0.014)` prints `$0.0140`
  (`client/src/lib/format.ts:7-15`). This is Q3.
- **AC-62 and NFR-6 cannot be tested in jsdom as written:**
  - `fireEvent.keyDown(Enter)` does not click a native button;
  - `user-event` is not a dependency (`client/package.json`);
  - client tests use `fireEvent` only (client INSIGHTS).

  This is Q4. A global `:focus-visible` style already exists (`client/src/vendor/ui/styles.css:214`).
- **AC-31 basis:** today's `PrBrief` requires `intent`, `blast`, `risks` and `history`. Under the new schema that shape
  fails, because `summary` and `review_focus` are missing.
- **Mock gaps:** `MockGitHubClient.getIssue` always succeeds, and `listClosingIssues` returns `[]`
  (`server/src/adapters/mocks.ts:234-243`). AC-12 and AC-18 need a GitHub stub local to the test (C14).
- **Logger capture (AC-34, NFR-4):** `buildApp` builds its own pino logger, so the test cannot inject a stream
  (`server/src/app.ts:51-61`). The plan passes the logger in as an argument, as intent does (`intent/routes.ts:33`). The
  test then calls `app.container.briefService.generate(ws, pr, captureLogger)` directly.

### Decisions taken
- Q1 execution mode → multi-agent (WS1, then WS2 ∥ WS3) — user, 2026-12-05.
- Q2 budget-dropped status → `truncated` with a reason — user, 2026-12-05.
- Q3 AC-70 format → brief-local `formatBriefTokens` and `formatBriefCost` in `PrBrief/helpers.ts` — user, 2026-12-05.
- Q4 keyboard tests → native buttons; role plus click assertions; the Enter part of AC-62 is marked
  "not verifiable in jsdom, native button semantics" for `plan-verifier` — user, 2026-12-05.
- Q5 intent snapshot → not stored. `PrBrief.intent` stays optional and unset — user, 2026-12-05.
- REC1 (extract linked issues behind a public `IntentService.linkedIssues` and add intent regression tests) → accepted — user, 2026-12-05.
- REC2 (brief grounding and budget fitting live in reviewer-core) → accepted — user, 2026-12-05.
- REC3 (`setTab` clears `file` and `line`) → accepted — user, 2026-12-05.
- REC4 (share the blocker-count rule) → accepted — user, 2026-12-05.
- Spec OQ-1 to OQ-6 → the spec's assumptions are applied:
  - agents are taken by `created_at`, then `id`, ascending;
  - caps are applied in code, never as schema `.max()`;
  - the rate limit is per client, as in `intent/routes.ts:30`;
  - degraded data counts as `degraded`;
  - the Intent block shows live intent.
- Inventory: there is no `linked_issue` entry when the PR references no issue. There is no `project_doc` entry when
  nothing is attached. In both cases nothing is missing.

### Constraints
- C1 Onion rule: routes → service → ports. Drizzle only in `repository.ts`. The service takes ports, not `Container`.
  Use another module only through its service. — `onion-architecture`
- C2 New wiring goes only through a `Container` getter; tests inject through `ContainerOverrides`. — `server/CLAUDE.md`
  Conventions, `server/src/platform/container.ts:54-70`
- C3 Routes declare zod `params` and `response` schemas through `withTypeProvider<ZodTypeProvider>()`. No hand-written
  `parse`. — `server/CLAUDE.md`, `server/src/modules/intent/routes.ts:12-36`
- C4 Errors are `AppError` subclasses: `NotFoundError` 404, `ValidationError` 422, `ExternalServiceError` 502,
  `ConfigError`. — `server/src/platform/errors.ts:19-53`
- C5 Prompt assembly, grounding and structured output belong in reviewer-core. reviewer-core does no I/O. Optional
  slots are left out when empty. — `server/CLAUDE.md`, `reviewer-core/CLAUDE.md`
- C6 Never weaken `wrapUntrusted` or `INJECTION_GUARD`. Every untrusted input gets its own block. — `reviewer-core/CLAUDE.md`
  Do not touch
- C7 Both `vendor/shared` copies stay byte-identical (`diff -r` is empty). Afterwards, typecheck every package. —
  root `CLAUDE.md`
- C8 `pr_brief` is unchanged and there is no migration. The head SHA lives in the JSON. — spec Interfaces;
  `server/CLAUDE.md` Do not touch
- C9 Tests that use `test/helpers/pg.ts` are named `*.it.test.ts`. — `server/CLAUDE.md` Gotchas
- C10 LLM prompt text lives in TS constants, not in `src/prompts/*.md`. — server INSIGHTS → "`src/prompts/*.md`
  templates are missing from `pnpm build`"
- C11 Prompt assertions use `MockLLMProvider.calls`. Failure paths use a fixture that fails the schema. — server
  INSIGHTS → "Assert on the real prompt…", "Testing an LLM failure path…"
- C12 One call is one `completeStructured` invocation, and `attempts` is recorded. — reviewer-core INSIGHTS → "Exactly
  one LLM call…"; spec D6
- C13 No diff hunk body line reaches reviewer-core or the model. Only `@@` header numbers do. — spec AC-9; reviewer-core
  INSIGHTS → "`UnifiedDiff.files[].hunks` has no heading…"
- C14 Do not change the existing mocks in `server/src/adapters/mocks.ts`; add test-local doubles. — reviewer-core
  INSIGHTS → "reviewer-core tests import the server's mocks…"
- C15 Client data goes only through `src/lib/hooks/*` → `api.ts`. Every UI string comes from next-intl (`brief`
  namespace; the banner uses `prReview`). — `client/CLAUDE.md`, spec NFR-7
- C16 Client tests use `fireEvent` plus `vi.mock` of the hook modules, with no MSW or userEvent. Use the `wrapper`
  option for rerender. — client INSIGHTS, `DiffTab.test.tsx:15-23`
- C17 When an existing component gains a `useTranslations(ns)`, extend its existing tests' provider messages.
  `diff-viewer` gets **no** new namespace; translated strings reach it through props. — client INSIGHTS → "A new
  `useTranslations(ns)` in a shared component…"
- C18 The `risk_brief` default exists twice: in `contracts/platform.ts` and in `client/src/lib/feature-models.ts`. Read
  the client mirror and do not change either. — client INSIGHTS → "`FEATURE_MODELS` has a hand-written client mirror"
- C19 Do not edit `client/src/vendor/**`, except the two contract copies through Step 1. — `client/CLAUDE.md`
- C20 Packages: pnpm for server and client, npm for reviewer-core. No relative imports across packages. The existing
  `reviewer-core/test → ../../server/src/adapters/mocks.js` import is legacy and may be used. — root `CLAUDE.md`
- C21 Exclude `server/clones/**` from searches. — root INSIGHTS → "`server/clones/` holds a full copy…"

### Reuse
- `server/src/modules/intent/service.ts:274-306` (`gatherIssues`), `:76-82` (`issueFailureReason`), `:221-236` (link
  classification) and `constants.ts:4-7` (`MAX_BODY_CHARS`, `MAX_ISSUES`, `MAX_ISSUE_CHARS`): the AC-12 rules, unchanged.
- `server/src/modules/intent/routes.ts:26-31`: per-route `rateLimit { max: 10, timeWindow: '1 minute' }` (AC-32).
- `server/src/modules/intent/service.ts:160-172, 191-210`: how errors map to `ExternalServiceError`, and the metadata-only
  log line (copy the pattern for AC-27 and AC-34).
- `server/src/modules/intent/repository.ts:32-53`: the workspace-scoped `getPull` join (a pattern; write a new one, do not import it).
- `server/src/modules/project-context/service.ts:158-202`, `helpers.ts:74,92`: the document order, dedupe, contained
  reads and per-document truncation for AC-11 and AC-19.
- `server/src/modules/agents/repository.ts:295-316`: `effectiveSkills` (enabled links, in link order).
- `server/src/modules/repo-intel/types.ts:57-87`: `BlastResult` → mapped onto the `BlastRadius` contract.
- `server/src/modules/smart-diff/classify.ts:14` (`classifyFile`) and `constants.ts:4` (`SMART_DIFF_ROLE_ORDER`): roles
  and role order. Importing a pure file across modules has a precedent (`smart-diff/service.ts:3`).
- `reviewer-core/src/intent.ts:91-157`: shape for `buildBriefMessages` and `generateBrief`; `renderIntentBlock`
  `:167-183` for the AC-16 stale label.
- `server/src/adapters/mocks.ts:90-106`: `MockLLMProvider.completeStructured` (fixture parsing, `attempts: 1`, `calls`).
- `server/test/smart-diff.it.test.ts:14-62`: integration-test scaffold (seed, insert repo, PR and `pr_files`).
- `client/.../IntentCard/IntentCard.tsx`: the risk chips at `:75-84` (to hide) and the footer pattern at `:112-118`;
  `IntentCard/helpers.ts:4-6` `shortSha`.
- `client/.../VerdictBanner/VerdictBanner.tsx`; the blocker rule at `ReviewRunAccordion.tsx:56`.
- `client/.../DiffTab/helpers.ts:11-36` (`buildViewGroups`, `defaultOpen`); `DiffTab/constants.ts:4`.
- `client/src/components/diff-viewer/FileCard/FileCard.tsx:63-65` (auto-collapse above `AUTO_EXPAND_MAX_LINES`);
  `helpers.ts:12-38` `parsePatch` (`newNo`).
- `client/src/lib/hooks/intent.ts`: hook pattern (the key factory, plus `setQueryData` on mutation success);
  `client/src/lib/hooks/core.ts:23-28` `useSettings`.

### Steps
| # | Module | Files (C create / M modify) | Change | Skills to apply | Review lenses | Constraints | Tests (add / update) | Covers |
|---|---|---|---|---|---|---|---|---|
| 0 | process (user / main session) | `specs/SPEC-02-pr-brief.md`, `specs/designs/pr-brief/**`, `specs/plans/spec-02-pr-brief.md` | **Gate.** The cross-model review of this plan happens first; keep its note for D3. Then the user commits the spec, designs and plan in a commit that touches no `server/src`, `client/src` or `reviewer-core/src`. The implementer starts only after this commit. The implementer never commits. | — | — | root `CLAUDE.md` Do not touch | `git log` check (Verification 7) | AC-75, AC-76 |
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/brief.ts` · M `client/src/vendor/shared/contracts/brief.ts` · M `server/test/contracts.test.ts` | Add `ReviewFocusItem {file, line: int, reason}`, `BriefModelOutput {summary, risks: Risk[], review_focus: ReviewFocusItem[]}` (no `.min`/`.max`). `PrBrief` becomes `{summary, intent?: Intent, blast?: BlastRadius, risks: Risks, review_focus, history?: PrHistory}`. Add `BriefInputKind` (`pr_title`, `pr_description`, `intent`, `blast_radius`, `blast_files`, `diff_stats`, `linked_issue`, `project_doc`), `BriefInputStatus` (`used`, `truncated`, `stale`, `degraded`, `missing`) and `BriefInput {kind, ref, status, reason: nullable, tokens: int}`. `StoredPrBrief = PrBrief.extend({head_sha, provider, model, attempts, tokens_in, tokens_out, cost_usd (nullable), generation_ms, generated_at, inputs})`. `PrBriefRecord = StoredPrBrief.extend({pr_id, stale})`. `PrBriefResponse {brief: PrBriefRecord.nullable()}` | zod | typescript-expert, security | C7, C8 | `contracts.test.ts`: a new-shape brief parses without `intent`/`blast`/`history`; the old `{intent, blast, risks, history}` fails `StoredPrBrief`; `BriefModelOutput` without `summary` fails | AC-36, AC-7 (basis), AC-31 (basis) |
| 2 | reviewer-core | C `reviewer-core/src/brief.ts` · M `reviewer-core/src/index.ts` · C `reviewer-core/test/brief.test.ts` | **Prompt:** `BRIEF_SYSTEM_PROMPT` (TS constant: data is untrusted; cite only listed files; risk-reference format `path`, `path:line` or `path:start-end`; a focus line must lie inside a listed hunk range for PR files; at most 8 of each; respect the stale-intent hint). **Types:** `BriefFileFact {path, additions, deletions, role, ranges[{start, count}]}` and `BriefPromptInput {title, description, intent: {intent, confidence, stale} \| null, blast: {summary, files: string[]} \| null, files, issues[{ref, title, text}], docs: ProjectContextDoc[]}`. **Messages:** `buildBriefMessages(input, {roleTotals?})` puts each input in its own `wrapUntrusted` block (`pr-title`, `pr-description`, `pr-intent` built with `renderIntentBlock`, `blast-radius`, `blast-files`, `diff-stats`, `linked-issue:<ref>`, the doc path). Empty slots are left out. **Budget:** `fitBriefInput(input, {maxTokens, count})` drops, in the AC-13 order, docs from last to first, then issues, then the description, then the blast files, then switches the per-file list to role totals. It returns `{messages, dropped[{kind, ref}], tokens per part, userTokens}`. **Call:** `generateBrief({llm, model, messages, sessionId})` makes ONE `completeStructured` call with `BriefModelOutput` at temperature 0 and returns `data`, tokens, cost, `attempts` and `model`. **Grounding:** `groundBrief(out, {prRanges: Map<path, ranges[]>, blastFiles: Set})` removes refs and items outside the brief files (AC-21, AC-23), drops a risk left with no refs (AC-22), drops an out-of-range line on a PR file that has hunks (AC-24) or a line below 1, dedupes by file and line keeping the first (AC-25), and caps at 8 of each in model order (AC-26). `parseRiskRef(ref)`. Export everything from `index.ts` | security | typescript-expert | C5, C6, C10, C12, C13, C20 | `brief.test.ts`: AC-8 (the user message holds exactly the listed blocks); AC-10 (`+N -M`, role, `@@ +10,5`); AC-13 (oversized fixture with a deterministic `count`: docs go first; title, intent and totals stay; result ≤ max); AC-16 (STALE label); AC-20 (every block is `<untrusted …>` and the system message holds none of their text); AC-21–26 on the grounding fixtures; `generateBrief` with `MockLLMProvider` records exactly one `completeStructured` | AC-8, 10, 13, 16, 20, 21–26, NFR-2 (unit) |
| 3 | server (intent) | M `server/src/modules/intent/helpers.ts` · M `…/intent/service.ts` · M `…/intent/types.ts` · C `server/test/intent-issues.test.ts` | REC1. Move the link-classification loop of `gather` (`service.ts:221-236`) into a pure `classifyBodyLinks(body, repo)` → `{issueRefs, docPaths, externals, ticketLinks}`. Add the public `IntentService.linkedIssues(workspaceId, prId)` → `LinkedIssue[]` (`{ref, title, status: 'fetched' \| 'unavailable', reason, text}`). It uses the same private `gatherIssues`, with refs from title + body (capped at `MAX_BODY_CHARS`): closing references first, dedupe, `MAX_ISSUES`, `MAX_ISSUE_CHARS`, and the same failure reasons. `detect` behaviour is unchanged | onion-architecture | security | C1, C4, C14 | `intent-issues.test.ts` (unit, `IntentService` with fake ports): closing refs come before body `#7`; dedupe; cap 3; text cut to 3,000 chars; `ConfigError` → `GitHub not configured`; 404 → `not found or no access`; `classifyBodyLinks` keeps the order of the old loop | AC-12, AC-18 (rules) |
| 4 | server (project-context) | M `server/src/modules/project-context/types.ts` · M `…/repository.ts` · M `…/service.ts` | Add `ContextStore.enabledAgentIds(workspaceId)`: `agents.enabled = true`, ordered by `created_at`, then `id`, ascending. Add `ProjectContextService.forBrief({workspaceId, clonePath})` → `{docs: ProjectContextDoc[], skipped[{path, reason: missing \| not_readable \| not_cloned}]}`: paths are each agent's own attachments plus those of its `effectiveSkills`, deduped by first occurrence through `orderRunDocs`. Reads use `readText` up to `MAX_DOC_BYTES`, then `truncateToTokens(MAX_DOC_TOKENS)`. No block budget; the brief budget applies. `forRun` is unchanged | onion-architecture, drizzle-orm-patterns | security | C1 | in Step 7 (`brief.it.test.ts`, AC-11 and AC-19) | AC-11, AC-19 |
| 5 | server (brief) | C `server/src/modules/brief/constants.ts` · C `…/helpers.ts` · C `…/types.ts` · C `…/repository.ts` · C `…/service.ts` | **Constants:** `MAX_INPUT_TOKENS = 8000`, `MAX_RISKS = 8`, `MAX_FOCUS = 8`, `CALL_NAME = 'risk_brief'`, reason strings. **Helpers (pure):** `hunkRanges(patch)` reads only lines starting with `@@` and takes `+c,d` (count defaults to 1); `blastToContract(BlastResult)` → `BlastRadius` plus a code-built summary (`N changed symbols · M callers in K files · E endpoints`) and the caller `file:line` list; `blastStatus` (throw or no changed symbols → missing with a reason; `degraded` → degraded with a reason); `buildInventory`; `isStale`; `readStored(json)` = `StoredPrBrief.safeParse` and null on failure. **Ports (`types.ts`):** `BriefStore {getPull(ws, id), listFiles(prId) → {path, additions, deletions, patch}, get(prId) → unknown, put(prId, json)}`; `BriefDeps {store, intent(ws, id), linkedIssues(ws, id), blast(repoId, files), projectDocs({workspaceId, clonePath}), resolveModel(ws), tokenizer, now}`. **Repository:** workspace-scoped join; `put` is an upsert on `pr_id`. **Service `get`:** 404 → read → parse → `{brief}` with `stale`. **Service `generate(ws, prId, log)`:** 404 → 0 files gives 422 `ValidationError` → `resolveModel`, catching `ConfigError` and re-throwing `ConfigError('No API key for <provider> (risk_brief). Add it in Settings.')` → gather intent, issues, blast and docs in parallel → `fitBriefInput` → `generateBrief`; a non-`AppError` becomes `ExternalServiceError('The brief model call (risk_brief) failed: …')` → `groundBrief` → `StoredPrBrief.parse` → `put` (only on success). `finally`: exactly one `log.info({call: 'risk_brief', prId, provider, model, attempts, estTokensIn, tokensIn, tokensOut, costUsd, outcome, inputs[{kind, ref, status, tokens}]})` with no input text | onion-architecture, drizzle-orm-patterns, security | typescript-expert | C1, C4, C5, C8, C12, C13 | `server/test/brief-helpers.test.ts` (unit): `hunkRanges` (`@@ -10,3 +10,5 @@` → `{10, 5}`; `+7` → count 1; body lines ignored); `blastToContract` summary; `blastStatus` cases; `readStored(oldShape)` → null | AC-1, 2, 5, 6, 7, 9, 14–19, 27–31, 33–35, NFR-1, 3, 4, 8, 9 |
| 6 | server (wiring) | C `server/src/modules/brief/routes.ts` · M `server/src/modules/index.ts` · M `server/src/platform/container.ts` | `GET /pulls/:id/brief` (response `PrBriefResponse`). `POST /pulls/:id/brief` (response `PrBriefRecord`, `config.rateLimit {max: 10, timeWindow: '1 minute'}`, passes `req.log`). Register `brief` in `modules/index.ts`. The `Container.briefService` getter wires `new BriefRepository(db)`, `intentService.get(...).intent`, `intentService.linkedIssues`, `repoIntel.getBlastRadius`, `projectContextService.forBrief`, `resolveFeatureModel(this, ws, 'risk_brief')` + `this.llm(provider)`, `tokenizer` and `Date.now` | fastify-best-practices, onion-architecture, security | typescript-expert | C1–C4 | in Step 7 | AC-1, 3, 30, 32 |
| 7 | server (tests) | C `server/test/brief.it.test.ts` | Testcontainers suite with a seeded workspace, a repo, a PR, and `pr_files` with patches (one holding `+const SECRET_MARKER = 1`); a second workspace for AC-30; a `mkdtemp` clone for documents; a test-local `GitHubClient` subclass for closing references, 404 and not configured (C14); a `RepoIntel` stub cast for blast present, degraded and missing; `MockSecretsProvider({})` for AC-28; a schema-failing fixture for AC-27 and NFR-8; a raw `pr_brief` insert for AC-31; a head SHA update for AC-33; `PUT /settings` `feature_models.risk_brief = {openai, gpt-x}` for AC-3; direct `briefService.generate(..., captureLog)` for AC-34 and NFR-4 | — | — | C9, C11, C14 | (the tests themselves) | AC-1–7, 9, 11, 12, 14–19, 21–24, 27–31, 33–35, NFR-1–4, 8, 9 |
| 8 | client (data) | C `client/src/lib/hooks/brief.ts` · M `client/src/lib/hooks/index.ts` · M `client/src/lib/types.ts` | `prBriefKey(prId) = ["pr-brief", prId]`; `usePrBrief` (GET); `useGenerateBrief` (POST, `onSuccess` → `setQueryData({brief})`). Re-export `PrBriefRecord`, `PrBriefResponse`, `BriefInput` and `ReviewFocusItem` types | frontend-ui-architecture, react-best-practices, next-best-practices | security, typescript-expert | C15 | through Step 10 tests (hooks mocked) | AC-42, 45, 46 |
| 9 | client (deep link) | M `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` · M `…/_components/DiffTab/DiffTab.tsx` · M `…/DiffTab/helpers.ts` · M `…/DiffTab/DiffTab.test.tsx` · M `…/DiffTab/helpers.test.ts` · M `client/src/components/diff-viewer/findings.ts` · M `…/DiffViewer/DiffViewer.tsx` · M `…/FileCard/FileCard.tsx` · M `…/CodeLine/CodeLine.tsx` · M `client/messages/en/brief.json` (keys `notInDiff`, `lineNotInDiff`) | **Page:** reads `file` and `line`; `openInDiff(file, line)` sets `tab=diff`, `file`, `line` in one `router.replace`; `setTab` deletes `file` and `line` (REC3); passes `focus` to `DiffTab` and `openInDiff` to `OverviewTab`. **DiffTab helpers:** `parseDiffFocus(search)` accepts only an integer `line ≥ 1`; `diffFocusQuery(search, file, line)`; `resolveFocus(files, focus)` → `ok` \| `file-missing` (not a PR file, or `patch == null`) \| `line-missing` (no `parsePatch` new-side line equals it). `buildViewGroups(..., focusFile)` sets `defaultOpen` for the group that holds it. **DiffTab** shows `t('brief.notInDiff')` and passes `focus = {file, line, lineNotice}` down. **diff-viewer:** a `DiffFocus` type; `FileCard` starts open when focused; its header and target line carry `data-focused="true"`; one effect calls `scrollIntoView` on the line, or on the header plus the `lineNotice` text when the line is missing; `CodeLine` takes a `focused` prop and a ref. **No new namespace in diff-viewer** | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, security | typescript-expert | C15, C16, C17, C19 | `DiffTab.test.tsx` (add `brief` to the provider messages; stub `Element.prototype.scrollIntoView = vi.fn()` in the file): AC-63 (300-line file in boilerplate → expanded diff), AC-64 (`scrollIntoView` on new-side line 12), AC-65 (highlight only on the target), AC-66 (blast file, and a PR file with no patch), AC-67 (line 999 → header scroll and notice). `helpers.test.ts`: `diffFocusQuery` → `tab=diff&file=src%2Fconfig.ts&line=12`; `parseDiffFocus` rejects `line=abc` and `0` | AC-62 (URL), 63–67 |
| 10 | client (brief UI) | C `…/_components/PrBrief/` (`PrBrief.tsx`, `RiskAreas.tsx`, `ReviewFocus.tsx`, `BlastBlock.tsx`, `InputsUsed.tsx`, `helpers.ts`, `constants.ts`, `styles.ts`, `index.ts`, `PrBrief.test.tsx`, `helpers.test.ts`) · M `…/OverviewTab/OverviewTab.tsx` · C `…/OverviewTab/OverviewTab.test.tsx` · M `…/IntentCard/IntentCard.tsx` (`hideRiskAreas?`) · C `…/VerdictBanner/helpers.ts` + `helpers.test.ts` · M `…/ReviewRunAccordion/ReviewRunAccordion.tsx` (use `countBlockers`) · M `client/messages/en/brief.json` | **`PrBrief` section** ("PR Brief" heading). **States:** loading; GET error + Retry; empty (Generate brief + the model name from `briefModelName(useSettings, FEATURE_MODELS)`); pending (skeleton, buttons disabled); populated. **Populated, top to bottom:** missing-inputs notice → `VerdictBanner` (newest `kind='review'` review; counts through `countBlockers`; text = brief summary) or the plain summary → row (`data-testid="brief-row"`): column 1 = `<IntentCard hideRiskAreas/>` + `RiskAreas`; column 2 = `BlastBlock` (summary plus `file:line`, or "unavailable: {reason}") → `ReviewFocus` → collapsible `InputsUsed` → footer (model, `formatBriefTokens`, `formatBriefCost` or "—", time, short SHA) + stale badge + refresh. **RiskAreas:** severity icon in severity colour plus the severity word; expand button; each reference is a `<button>` → `openInDiff(parseRiskRef)`. **ReviewFocus:** an ordered list of `<button>` items `file:line — reason`. Generation errors show the server message + Retry and keep the previous brief. All model text is rendered as JSX text. **OverviewTab:** `PrBrief` above the description; `IntentCard` is rendered by `PrBrief`. **brief.json:** new keys; `block.risks` = "Risk areas"; `unavailableHint` reworded | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, security | typescript-expert | C15–C19 | `PrBrief.test.tsx` (`vi.mock` of `@/lib/hooks/brief`, `@/lib/hooks/intent`, `@/lib/hooks/reviews`, `@/lib/hooks/core`): one case per AC-38–61 and AC-68–72 Verify line, plus NFR-6 (every action is a `button` without `tabIndex=-1`, and click triggers it). `helpers.test.ts`: `parseRiskRef` (`src/a.ts:12-18` → 12, `pkg.json` → null), `briefModelName`, formatters (`8.2K→1.3K`, `$0.014`, null → "—"), `missingInputs`. `OverviewTab.test.tsx`: heading above the description. `VerdictBanner/helpers.test.ts`: dismissed CRITICAL findings do not count | AC-37–61, 68–72, NFR-6, NFR-7 |
| 11 | docs | M `server/README.md` (module map: `brief /pulls/:id/brief GET·POST`) · M `client/README.md` (PR route: `GET/POST /pulls/:id/brief`, `?tab=diff&file=&line=`) | Documentation only | — | — | — | — | technical |
| D1–D6 | process (user / main session) | the feature PR | **D1:** open the PR with an implementation section (AC-73). **D2:** link the demo video (AC-74). **D3:** add the cross-model plan-review note, naming the model and what it found (AC-77). **D4:** run `plan-verifier` and attach its report, with every `SPEC-02/AC-n` and `NFR-n` met or "not verifiable" plus a reason (AC-78). **D5:** attach the `workflow-retro` result and the cost report (AC-79). **D6:** `/pr-self-review` before `gh pr create` | — | — | root `CLAUDE.md` | inspection | AC-73–79 |

### Skill rules per step
- **Step 1 · zod:**
  - export each schema together with its `z.infer` type;
  - use `z.enum` for kind and status;
  - use `.nullable()` for nullable metadata and `.optional()` only for `intent`, `blast` and `history`;
  - compose with `.extend()`, not by copying fields;
  - keep `.min()`, `.max()` and `.positive()` out of `BriefModelOutput`, because strict `json_schema` may reject them
    (reviewer-core INSIGHTS Open Question), so caps go into code.
- **Step 2 · security:**
  - each untrusted input goes in its own `wrapUntrusted` block, and labels from paths or refs are escaped by `wrapUntrusted`;
  - the system message is a constant, with no interpolated input;
  - grounding treats model output as untrusted: validate every path against the allow-sets, never resolve it as a filesystem path;
  - no denylist scanning of the text (`reviewer-core/CLAUDE.md`).
- **Step 3 · onion-architecture:**
  - `linkedIssues` throws only `AppError` subclasses;
  - pure parsing goes in `helpers.ts`;
  - the service reaches GitHub only through the `GitHubResolver` port;
  - this is a behaviour-preserving move ("Never change behavior while moving code across rings").
- **Step 4 · onion-architecture:** the new port method is declared in `types.ts`, not in the repository.
- **Step 4 · drizzle-orm-patterns:** select only `{id}`; `orderBy(asc(createdAt), asc(id))`; return `string[]`, not rows.
- **Step 5 · onion-architecture:**
  - the service takes `BriefDeps` (interfaces and functions), not `Container`;
  - no `drizzle-orm`, `db/*`, `fastify` or adapter imports in `service.ts`, `helpers.ts` or `types.ts`;
  - `now` is injected;
  - another module is used only through its service or facade, plus the pure `smart-diff/classify.ts` import.
- **Step 5 · drizzle-orm-patterns:**
  - upsert with `insert … onConflictDoUpdate({target: prBrief.prId})`;
  - the `getPull` join filters on `pullRequests.workspaceId`;
  - map rows to port types at the boundary.
- **Step 5 · security:**
  - never put PR, issue, document or intent text in logs or error messages; provider error text goes into
    `ExternalServiceError` only as the cause message, as intent does;
  - store nothing unvalidated: `StoredPrBrief.parse` comes before `put`;
  - the 404 tenancy check comes before any other read.
- **Step 6 · fastify-best-practices:**
  - schema-first `params` and `response`;
  - one service call per handler;
  - rate limit through route `config`.
- **Step 6 · onion-architecture:** wiring only in `Container`; the route does not import Drizzle.
- **Step 6 · security:**
  - `IdParams` validates `:id`;
  - a resource from another workspace gives 404, never 403;
  - error bodies come only from the global handler.
- **Steps 8–10 · frontend-ui-architecture:**
  - `PrBrief` is route-local in `_components/`, because only Overview uses it;
  - pure rules (`parseRiskRef`, newest review, model name, formatters, `resolveFocus`) go in `helpers.ts`, not in JSX;
  - `countBlockers` is promoted only because it now has a second consumer (REC4);
  - diff-viewer stays app-agnostic (focus comes in through props).
- **Steps 8–10 · react-best-practices:**
  - derive, don't store: no `useState` copy of the brief or the focus;
  - the only effect is the `scrollIntoView` sync with the DOM;
  - icon-only buttons (refresh, expand) carry `aria-label` from i18n;
  - URL state (tab, file, line) stays in search params.
- **Steps 8–10 · next-best-practices:** `"use client"` on interactive components only; the page stays a thin client
  page reading `useSearchParams`, as today.
- **Steps 9–10 · react-testing-library:**
  - query by role or text first, and use `data-testid` only for the row container;
  - one test per Verify line, at the component seam;
  - wait for async results with `findBy`, never with timeouts.
- **Steps 9–10 · security:**
  - deep-link `file` and `line` are untrusted: match them only against `pr.files`, render them as text, and parse
    `line` as an integer of at least 1;
  - model text is never passed to `Markdown` or `dangerouslySetInnerHTML` (AC-72).

### Execution
**Multi-agent (chosen):**

| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| Gate | user / main session | 0 | spec, designs, plan | — | 0 |
| WS1 | implementer | 1, 2 | both `contracts/brief.ts`, `server/test/contracts.test.ts`, `reviewer-core/src/{brief,index}.ts`, `reviewer-core/test/brief.test.ts` | Gate | 1 |
| WS2 | implementer | 3–7, 11 (server part) | `server/src/modules/{intent,project-context,brief}/**`, `server/src/modules/index.ts`, `server/src/platform/container.ts`, `server/test/{intent-issues,brief-helpers}.test.ts`, `server/test/brief.it.test.ts`, `server/README.md` | WS1 | 2 |
| WS3 | implementer | 8–10, 11 (client part) | `client/src/**` except `vendor/**`, `client/messages/en/brief.json`, `client/README.md` | WS1 | 2 |
| Integration | main session | Verification 1–7 | — | all | 3 |
| Delivery | user / main session | D1–D6 | — | Integration | 4 |

- Each brief lists the other streams' files as "owned elsewhere".
- WS2 runs only `cd server && pnpm typecheck` and its step tests. WS3 runs only `cd client && pnpm typecheck` and its step tests.
- WS2 and WS3 work in different packages with no alias link between them.

**Single-agent alternative:** one `implementer` runs Steps 1–11 in order after the Gate. Then comes Integration, then
Delivery. This is about 11 steps: simpler, with fewer tokens spent on briefs, and slower wall-clock.

### Contract changes
- Changed in both copies: `PrBrief` gains `summary` and `review_focus`; `intent` and `blast` become optional; `history`
  becomes optional. The only consumer is the client `lib/types.ts` re-export.
- New in both copies: `ReviewFocusItem`, `BriefModelOutput`, `BriefInputKind`, `BriefInputStatus`, `BriefInput`,
  `StoredPrBrief`, `PrBriefRecord`, `PrBriefResponse`.
  - Consumers: reviewer-core `brief.ts`, the server `brief` module, and the client hooks and `PrBrief`.
  - `mcp/` does not import `@devdigest/shared` (root INSIGHTS), so it is unaffected.
- reviewer-core public API: new `brief.ts` exports. Existing exports are unchanged.

### Migrations
- Needed: **no**. `pr_brief (pr_id, json)` is unchanged, and the head SHA plus metadata live in the JSON (C8).

### Verification (run in this order)
1. `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing (C7, AC-36).
2. `cd reviewer-core && npm run typecheck && npm test`: the engine, prompt, budget and grounding (AC-8, 10, 13, 16, 20, 25, 26).
3. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`: reviewer-core and contracts
   through the alias; contracts, intent-issues and brief helpers.
4. `cd server && pnpm exec vitest run .it.test` (Docker): `brief.it.test.ts`, plus regressions in the intent,
   project-context and run suites.
5. `cd client && pnpm typecheck && pnpm test`. If you see `does not satisfy the constraint 'AppRoutes'`, regenerate
   `.next` (`client/CLAUDE.md` Gotchas). Also check that the output shows no `MISSING_MESSAGE` lines.
6. `./scripts/e2e.sh`: the Overview and Files changed journeys changed (flows 02 and 05). It uses an isolated DB, so it
   needs no approval (`server/CLAUDE.md`).
7. AC-76: `git log --reverse --format='%h %s' --name-only $(git merge-base main HEAD)..HEAD`. The commit that adds the
   spec and the plan must come before the first commit that touches `server/src`, `client/src` or `reviewer-core/src`.
8. Done by the user (optional, paid or manual): NFR-5 (20 `GET` requests; the 19th fastest is at most 300 ms); a real
   `risk_brief` run for the demo video.

### Acceptance criteria (definition of done)
| Check | Proves | Checked by |
|---|---|---|
| AC1 Read path: 200 with no brief, cached read without an LLM call, stale flag, old shape → null, 404 for another workspace | SPEC-02 AC-1, 2, 30, 31, 33, NFR-1 (GET), NFR-9 | `server/test/brief.it.test.ts` |
| AC2 Generation: resolved model, one call, store and replace with head SHA, POST equals GET, metadata with `attempts: 1` | AC-3, 4, 5, 6, 35, NFR-1 | `brief.it.test.ts` |
| AC3 Input content: only allowed sources, no `SECRET_MARKER`, document union and order, linked-issue order | AC-8, 9, 11, 12 | `reviewer-core/test/brief.test.ts`, `brief.it.test.ts` |
| AC4 Budget at most 8,000 tokens, drop order, inventory records the cuts | AC-13, 14, NFR-2 | `brief.test.ts`, `brief.it.test.ts` |
| AC5 Missing, stale and degraded inputs recorded | AC-15, 16, 17, 18, 19 | `brief.it.test.ts`, `server/test/intent-issues.test.ts` |
| AC6 Untrusted blocks | AC-20 | `brief.test.ts` |
| AC7 Output grounding, dedupe, caps | AC-21–26, NFR-3 | `brief.test.ts`, `brief.it.test.ts` |
| AC8 Errors: 502, Settings message, 422, previous brief unchanged | AC-7, 27, 28, 29, NFR-8 | `brief.it.test.ts` |
| AC9 One metadata log line per request | AC-34, NFR-4 | `brief.it.test.ts` (captured logger) |
| AC10 Rate limit 10 per minute on POST | AC-32 | inspection of `server/src/modules/brief/routes.ts` |
| AC11 Contract fields in both copies | AC-36 | inspection; Verification 1 |
| AC12 Overview brief UI: states, layout, risks, focus, banner, footer, plain text, keyboard | AC-37–61, 68–72, NFR-6 | `PrBrief.test.tsx`, `PrBrief/helpers.test.ts`, `OverviewTab.test.tsx`, `VerdictBanner/helpers.test.ts` |
| AC13 Deep link into Files changed | AC-62–67 | `DiffTab.test.tsx`, `DiffTab/helpers.test.ts`, `PrBrief.test.tsx` |
| AC14 i18n: no literal UI strings; keys in `brief.json` | NFR-7 | inspection |
| AC15 Read latency | NFR-5 | measurement by the user |
| AC16 Process artefacts | AC-73–79 | inspection of the PR (D1–D6); Verification 7 |
| AC17 Every package typechecks; intent `detect` unchanged | technical | Verification 2–5 |

### Out of scope (other agents or the user)
- Spec changes, including any rewording of the AC-70 or AC-62 Verify lines after Q3 and Q4: the user or caller.
- Architecture review and security review: separate agents.
- `/pr-self-review`, commits (including the Step 0 gate), push, PR creation and attachments: the user.
- The full L04 blast route and card, MCP brief tool, history row, auto-generation, secret redaction: spec non-goals.

### Risks / open questions
- **Intent refactor without a safety net:** Step 3 adds the first intent tests. Run them before and after moving the loop.
- **Duplicated risk-reference parsing:** `parseRiskRef` exists in reviewer-core and, as a mirror, in
  `client/.../PrBrief/helpers.ts`, because the client has no reviewer-core alias. Both tests pin `path:start-end` → start
  line. Each copy gets a comment that points to the other.
- **Blast status:** with the ripgrep fallback, blast is always recorded as `degraded` (`repo-intel/service.ts:297-303`).
  Only a persistent index gives `used`.
- **Agent order ties (AC-11):** two inserts can share `created_at`, so the `id` tie-break is used. The test inserts the
  agents with explicit `createdAt` values.
- **Synchronous POST:** a slow model holds the request for up to about 90 s per attempt (spec OQ-2). It is not checked
  whether `client/src/lib/api.ts` sets a fetch timeout.
- **Default model:** `risk_brief` defaults to `openai`/`gpt-4.1`, so the demo needs `OPENAI_API_KEY`. Otherwise AC-28 shows.
  Settings → Models always saves `openrouter` (client INSIGHTS).
- **Two concurrent generations (EC-18):** the last write wins, which is acceptable under AC-5.
