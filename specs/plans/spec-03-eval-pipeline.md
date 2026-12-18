# Development Plan: SPEC-03 Eval pipeline (M6)

> Written by the `implementation-planner` subagent from `specs/SPEC-03-eval-pipeline.md` (approved 2026-12-12).
> Status: **approved by the user on 2026-12-12; implementation starts in a new session**. The user answered the requirements review on 2026-12-12:
> Q1–Q5 take the defaults, REC1–REC5 are accepted, and the execution mode is multi-agent.

## Implementation Plan — Eval pipeline: a regression suite for the review agent
**Goal:** Accepted and dismissed findings become curated `must_find` / `must_not_flag` eval cases, owned by an agent.
Each eval run works on a frozen snapshot of the agent's confirmed cases and of its configuration. Code scores it, with
no LLM, by same file plus an overlapping line range. Runs get history, a Compare view, an Evals tab in the agent
editor and an Eval Dashboard. `pnpm verify:l06` proves the scoring and snapshot rules without a model.
**Requirements source:** `specs/SPEC-03-eval-pipeline.md` · **Plan file:** `specs/plans/spec-03-eval-pipeline.md`
**Execution mode:** multi-agent (user, 2026-12-12). WS1 contracts → wave 2: WS2 server ∥ WS3 client → Integration.
**Modules touched:** server | client | shared-contracts (both `vendor/shared` copies). reviewer-core and mcp have no
code changes. reviewer-core is typechecked anyway, because it is an alias dependent of `server/src/vendor/shared`.
**Context read:** root `CLAUDE.md` + `INSIGHTS.md`; `server/`, `client/`, `reviewer-core/` `CLAUDE.md` + `INSIGHTS.md`;
`.claude/skills/pr-self-review/references/routing.md`; `.claude/agents/implementer.md` (Stream mode);
`specs/plans/spec-02-pr-brief.md` (format); mockups `03-eval-dashboard.png` and `05-agent-editor-evals-tab.png`;
the code listed under Reuse.

### Requirements
- SPEC-03/AC-1 … AC-86 and NFR-1 … NFR-7, as written in `specs/SPEC-03-eval-pipeline.md:106–328`. No AC is withdrawn.
- How they are verified:
  - AC-70, AC-71, AC-72 are manual demonstrations by the user (Delivery D1).
  - NFR-4 is a measurement recorded in the PR. Step 3 adds a timed test for it.
  - AC-81, AC-82, NFR-5 and NFR-6 are inspections.
  - Everything else is a test.
- Scoring rule and its limits: `:76–94`. Interfaces: `:330–347`. Decisions D1–D17: `:396–413`. Assumed OQ-1…OQ-14:
  `:415–429`.

### Decisions taken
- Q1 (prompt contents) → default. An eval run prompt has the snapshot system prompt, the snapshot effective skills,
  the case diff, the case PR body as `prDescription`, and a task line built from the case PR title. There are **no**
  project-context documents, no PR intent, no callers, no repo map and no rank note.
- Q2 (where history lives) → default.
  - Run history, Compare, run detail and the alert banner live only on `/eval/agents/[id]`.
  - The agent editor Evals tab shows: the metrics of the latest done run; the case list with each case's result; Run
    all evals with its progress; New eval case and the case editor; a "View full dashboard →" link.
- Q3 (stored diff) → default. A case diff is rebuilt from `pr_files.patch` with the logic of `diffFromPrFiles` and
  stored as raw text in `eval_cases.input_diff`.
- Q4 (finding of a deleted agent) → default.
  - Server: 422 with the AC-10 message.
  - Client: the action is disabled with the AC-10 hint whenever the review has no resolvable agent name.
- Q5 (the decision changes after conversion) → default. The case does not change. The card keeps "Open eval case".
- REC1 accepted: `FindingRecord.eval_case_id` is filled by a LEFT JOIN in `reviewsForPull`.
- REC2 accepted: FK `agent_id … ON DELETE CASCADE` on `eval_cases` and `eval_runs`; `eval_run_results` cascades from
  `eval_runs`; `source_finding_id ON DELETE SET NULL`; `owner_kind` / `owner_id` are kept.
- REC3 accepted: the eval executor calls `reviewPullRequest` directly. It never writes `agent_runs`, `reviews`,
  `findings`, `run_traces` or `run_skills`.
- REC4 accepted: `agents.eval_dataset_version int NOT NULL DEFAULT 0`, increased by 1 in the same transaction as the
  case write.
- REC5 accepted, these are reused:
  - the reaper pattern;
  - `lineDiff`, promoted to `client/src/lib/line-diff.ts`;
  - `LineChart` / `MetricCard` / `Modal` from `@devdigest/ui`;
  - `formatCost`;
  - the ConfigError re-throw;
  - fire-and-forget runs with polling.

  Cases run sequentially. Scoring is a pure server domain module.
- Planner defaults where the spec is silent. These are not new behaviour, and the user can override them at approval:
  - P1. Confirm on a case that is already confirmed returns it unchanged and does **not** raise the dataset version
    (AC-23 counts real changes only).
  - P2. Editing a case keeps its status. AC-13 saves name, expectations and notes only; the diff and PR text of a
    case are not editable after create.
  - P3. A run's grounding pass rate uses grounded ÷ (grounded + dropped) from `ReviewOutcome`. The scope filter
    never runs, because no intent is passed.
  - P4. A from-finding case copies the finding's severity, category and title into the expectation as display
    fields (Glossary `:50–51`).
  - P5. `verify:l06` contains exactly the five test files under Step 7.

### Constraints
- C1 Onion layers apply in `server/src/modules/eval/`:
  - `routes.ts` → `service.ts` / `executor.ts` → ports in `types.ts` ← `repository.ts`;
  - pure rules live in `scoring.ts` / `helpers.ts`;
  - the service and the executor take interfaces and functions, never `Container`;
  - no `drizzle-orm`, `db/*`, `fastify` or `adapters/*` imports outside `repository.ts` and `routes.ts`.

  Source: `onion-architecture` (Hard rules, Pre-finish checklist).
- C2 The diff parser reaches the service only as an injected function, `parseDiff: (text) => UnifiedDiff`. It is wired
  in `Container` from `adapters/git/diff-parser.ts`. Source: `onion-architecture` (application must not import
  `adapters/*`).
- C3 Route input is validated only through route zod schemas, via `withTypeProvider<ZodTypeProvider>()`. There are no
  hand-rolled `.parse(req.body)` calls. A validation failure is answered with 422 by the global handler (NFR-3,
  AC-15). Sources: `server/CLAUDE.md` → Conventions; `server/src/app.ts:130–160`.
- C4 Errors are `AppError` subclasses only. Add `ConflictError` (409, `code: 'conflict'`, `details`) to
  `platform/errors.ts`; this repo has no generic 409 yet (`server/src/platform/errors.ts:7–59`). No `reply.code` for
  domain errors. Source: `server/CLAUDE.md` → Conventions.
- C5 AC-42 must be a **4xx**. `Container.buildLlm` throws `ConfigError` (500) with an env-var name
  (`server/src/platform/container.ts:321–343`). The eval service catches that error and throws
  `ValidationError('No API key for <provider>. Add it in Settings → API Keys.')`. Pattern:
  `server/src/modules/brief/service.ts:122–123`. See also `server/INSIGHTS.md` → "LLM key `ConfigError`s name the env
  var, not Settings".
- C6 The review logic stays in reviewer-core. The server calls `reviewPullRequest` and `renderSkillBlock` unchanged.
  `groundFindings`, `INJECTION_GUARD` and `wrapUntrusted` are not touched. Sources: `server/CLAUDE.md` →
  Conventions; `reviewer-core/CLAUDE.md` → Do not touch.
- C7 Every workspace-owned lookup filters by `workspaceId`. A miss is `NotFoundError` (404), never 403 (AC-11).
  Pattern: `server/src/modules/reviews/findings.ts` (`actOnFinding`).
- C8 Migrations:
  - edit `src/db/schema/**` only, then run `pnpm db:generate`;
  - never edit, rename or delete existing migration files (`meta/_journal.json` and the new snapshot are changed only
    by the generator);
  - **never** run `pnpm db:migrate` or `./scripts/dev.sh` (user gate G1).

  Sources: `server/CLAUDE.md` → Do not touch; root `CLAUDE.md`.
- C9 Avoid drizzle-kit's interactive "rename?" prompt, which an agent cannot answer. It fires when one table loses and
  gains columns in the same generate. So generate **two** migrations: 0014 has removals only, 0015 has the additions.
  Source: drizzle-kit generate behaviour. Open: if the first generate still prompts, stop and report it (Risks R1).
- C10 A test that imports `test/helpers/pg.ts` is named `*.it.test.ts` and gates with
  `dockerAvailable() ? describe : describe.skip`. Sources: `server/CLAUDE.md` → Gotchas;
  `server/test/helpers/pg.ts:23–33`.
- C11 Both copies of the shared contracts stay byte-identical, and `diff -r` must print nothing. Sources: root
  `CLAUDE.md`; `client/CLAUDE.md` → Gotchas.
- C12 Client data flows only through `src/lib/hooks/*` → `src/lib/api.ts`. There is no `fetch` in components. Source:
  `client/CLAUDE.md` → Conventions.
- C13 Every user-visible string comes from `client/messages/en/*.json` (NFR-5). Statuses and deltas carry a text label
  or sign, not colour only (NFR-6). Sources: `client/CLAUDE.md`; spec `:323–326`.
- C14 Untrusted text is rendered as plain text, never through `Markdown` or `dangerouslySetInnerHTML` (AC-24). This
  covers case diffs, PR title and body, finding text, expectations and system prompts. Source: spec "Untrusted inputs"
  `:367–376`.
- C15 Agent editor tabs live in two lists. Add `evals` to both `TABS` (`AgentEditor/constants.ts`) and `VALID_TABS`
  (`client/src/app/agents/[id]/page.tsx:15`). Source: `client/INSIGHTS.md` → "A new agent editor tab must also be
  added to `VALID_TABS`".
- C16 Editing `src/vendor/**` is allowed only for the `vendor/ui/nav.ts` sidebar groups. Never edit `vendor/ui/kit` or
  `charts`. Source: `client/CLAUDE.md` → Do not touch.
- C17 Client tests use `fireEvent` and `vi.mock` of `@/lib/hooks/*` or `@/lib/api`, with no MSW and no `userEvent`.
  `vitest` path filters under `[id]` / `[repoId]` fail, so filter by file name. Source: `client/INSIGHTS.md` (two
  entries: "The `react-testing-library` skill assumes MSW…", "`vitest run` with a path under `[repoId]/[number]`…").
- C18 Use pnpm in `server/` and `client/`, npm in `reviewer-core/`. No relative imports across packages: use
  `@devdigest/shared` and `@devdigest/reviewer-core`. Source: root `CLAUDE.md` → Gotchas.
- C19 Integration tests create their own `openai` agent via `POST /agents` and inject `MockLLMProvider` through
  `overrides.llm.openai`. Seeded agents use `openrouter`, which the mock cannot serve. Source: root `INSIGHTS.md` →
  "M4 `mcp/` is a fifth package…".
- C20 `server/test/**` is not covered by `pnpm typecheck`, so test type errors show only when vitest runs. Source:
  `server/INSIGHTS.md` → "`pnpm typecheck` never checks `test/**`".
- C21 A new `useTranslations(ns)` in a shared component needs that namespace in every existing test provider that
  renders it. Source: `client/INSIGHTS.md` → "A new `useTranslations(ns)` in a shared component…".

### Reuse
- `reviewer-core/src/review/run.ts:102–120, 229–240`: `ReviewOutcome.review.findings` (grounded), `.dropped`
  (invalid citations) and `.costUsd`. These are everything AC-49–53 and AC-63 need, so reviewer-core needs no change.
- `server/src/modules/reviews/diff-loader.ts:34–44` (`diffFromPrFiles`): the pattern for building the case diff text
  (`diff --git` / `---` / `+++` + patch). Factor the text builder into an exported pure `prFilesToDiffText(files)` and
  make `diffFromPrFiles` call it.
- `server/src/modules/agents/repository.ts:295–315` (`effectiveSkills`): returns id, name, description, body and
  version, which covers the configuration snapshot (AC-28, EC-9).
- `server/src/app.ts:71–87` + `ReviewService.reapStaleRuns`: the boot-reaper pattern for AC-43.
- `server/src/modules/reviews/helpers.ts:83–94` (`taskLine`): extract its trusted rule sentence into an exported
  `TASK_RULES`, so the eval task line reuses it without copying text.
- `server/src/modules/brief/routes.ts`: route shape (`getContext`, `IdParams`, one service call).
- `server/src/adapters/mocks.ts:60–107` (`MockLLMProvider`, `.calls`), `MockSecretsProvider`, `MockGitClient`.
- `client/src/app/skills/[id]/_components/SkillDetail/_components/VersionsTab/helpers.ts:13` (`lineDiff`): promote to
  `client/src/lib/line-diff.ts` (second consumer, AC-67).
- `client/src/lib/format.ts:7–10` (`formatCost`: null → "—"), `@devdigest/ui` `LineChart`, `MetricCard`, `Modal`,
  icons `Gauge` and `FlaskConical`.
- `client/src/components/app-shell/helpers.ts:35` (`/eval` active key), `shell.nav.eval`, `agents.editor.tabs.evals`,
  the `eval.json` keys (`dashboard.*`, `caseEditor.*`, `evalsTab.*`, `page.*`).

### Steps
| # | Module | Files (C create / M modify) | Change | Skills to apply | Review lenses | Constraints | Tests (add / update) | Covers |
|---|---|---|---|---|---|---|---|---|
| G0 | process (user) | `specs/SPEC-03-eval-pipeline.md`, `specs/designs/eval-pipeline/**`, `specs/plans/spec-03-eval-pipeline.md` | **Gate.** The user commits the spec, designs and plan (a clean revert point, see root INSIGHTS "A stopped subagent leaves half-done edits"). Streams start after that. Implementers never commit. | — | — | root `CLAUDE.md` | — | technical |
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/knowledge.ts` · M `…/eval-ci.ts` · M `…/review-api.ts` · the same three under `client/src/vendor/shared/contracts/` · M `server/test/contracts.test.ts` | **knowledge.ts:** keep `EvalOwnerKind`. Add `EvalExpectationKind = z.enum(['must_find','must_not_flag'])` and `EvalExpectation = {kind, file: string.min(1), start_line: int.min(1), end_line: int.min(1), severity?: Severity, category?: FindingCategory, title?: string}` with `.superRefine` adding an issue at path `['end_line']` when `start_line > end_line`. Add `EvalExpectations = z.array(EvalExpectation).min(1)` and `EvalCaseStatus = z.enum(['draft','confirmed'])`. Reshape `EvalCase` to `{id, agent_id, owner_kind, owner_id, name, input_diff, pr_title, pr_body, expectations, notes: nullable, status, source_finding_id: nullable, created_at, updated_at}`. Add `EvalSkillSnapshot {id, name, version}` and `EvalConfigSnapshot {provider: Provider, model, system_prompt, prompt_version: int, strategy, skills: EvalSkillSnapshot[]}`. Add `EvalMetrics {recall, precision, grounding_pass_rate: number.min(0).max(1).nullable(); invalid_citations, unlabeled_findings, cases_passed, cases_scored, cases_total: int}`. Add `EvalRunStatus = z.enum(['running','done','partial','failed'])`. Reshape `EvalRun` into the run record `{id, agent_id, agent_name, status, started_at, finished_at: nullable, dataset_version, prompt_version, provider, model, config: EvalConfigSnapshot, cost_usd: nullable, progress: {done, total}, metrics: EvalMetrics, error: nullable}`. `EvalPerTrace` is removed. **eval-ci.ts:** `EvalCaseInput {name: min(1), input_diff: string, pr_title: string, pr_body: string.default(''), expectations: EvalExpectations, notes: nullish}`; `EvalCaseUpdate {name, expectations, notes}`; `EvalCaseFromFinding {name: min(1)}`; `EvalCaseResult = z.enum(['passed','failed','error','never_run'])`; `EvalCaseList {dataset_version: int, cases: EvalCase.extend({last_result: EvalCaseResult})[]}`; `EvalExpectationOutcome = EvalExpectation.extend({outcome: z.enum(['found','missed','hit','not_hit'])})`; `EvalRunResult {case_id: nullable, case_name, status: z.enum(['passed','failed','error']), expectations: EvalExpectationOutcome[], findings: Finding[], invalid_citations: {finding: Finding, reason}[], unlabeled_findings: int, returned_findings: int, cost_usd: nullable, error: nullable}`; `EvalRunRecord = EvalRun.extend({results: EvalRunResult[]})`; `EvalRunStart {run_id, status}`; `EvalTrendPoint {run_id, started_at, recall, precision, grounding_pass_rate (nullable)}`; `EvalAgentRuns {runs: EvalRun[], trend: EvalTrendPoint[]}`; `EvalDashboard {agents: {agent_id, agent_name, model, last_run: EvalRun}[], recent_runs: EvalRun[]}`. **review-api.ts:** `FindingRecord` gains `eval_case_id: z.string().nullish()` | zod | typescript-expert | C11, C18 | `contracts.test.ts`: replace the old `EvalRun.parse` fixture with the new run record. Add: `EvalExpectation` rejects `start_line 5 / end_line 3` with path `end_line`, rejects `file: ''` and `kind: 'maybe'`; `EvalExpectations` rejects `[]`; `FindingRecord` parses with and without `eval_case_id` | AC-14/15 (schema basis), AC-8 (contract), NFR-7 |
| 2 | server (schema) | M `server/src/db/schema/eval.ts` · M `server/src/db/schema/agents.ts` · C `server/src/db/migrations/0014_*.sql` + C `0015_*.sql` + their `meta/*_snapshot.json` + M `meta/_journal.json` (generator only) | **Generate 1 (0014, removals only):** `eval_runs` drops `case_id` (with its FK), `actual_output`, `pass`, `duration_ms`. Run `pnpm db:generate`. **Generate 2 (0015, additions):** <br>• `agents`: `eval_dataset_version integer NOT NULL DEFAULT 0`. <br>• `eval_cases`: `agent_id uuid NOT NULL → agents.id ON DELETE CASCADE`; `status text NOT NULL DEFAULT 'draft'`; `source_finding_id uuid → findings.id ON DELETE SET NULL`; `created_at`, `updated_at timestamptz NOT NULL DEFAULT now()`; index `(agent_id)`; unique index on `source_finding_id`. `expected_output` stores the expectations array and `input_meta` stores `{pr_title, pr_body}`, so neither is renamed. <br>• `eval_runs`: `workspace_id → workspaces ON DELETE CASCADE`; `agent_id NOT NULL → agents ON DELETE CASCADE`; `status text NOT NULL`; `finished_at timestamptz`; `dataset_version`, `prompt_version` int NOT NULL; `provider`, `model` text NOT NULL; `config_snapshot jsonb NOT NULL`; `cases_snapshot jsonb NOT NULL`; `cases_total`, `cases_done` int NOT NULL DEFAULT 0; `invalid_citations`, `unlabeled_findings`, `cases_passed`, `cases_scored` int; `error text`. `ran_at` = start time; `citation_accuracy` = grounding pass rate; `recall`, `precision`, `cost_usd` are kept. Index `(agent_id, ran_at)` and a **partial unique index** `(agent_id) WHERE status = 'running'`. <br>• New `eval_run_results`: `id`; `run_id → eval_runs ON DELETE CASCADE`; `case_id → eval_cases ON DELETE SET NULL`; `case_name text NOT NULL`; `position int NOT NULL`; `status text NOT NULL`; `expectations jsonb NOT NULL`; `findings jsonb NOT NULL`; `invalid_citations jsonb NOT NULL`; `unlabeled_findings`, `returned_findings` int NOT NULL; `cost_usd double precision`; `error text`; index `(run_id)`. <br>Show both SQL files in the report. **⚠ generate only** | drizzle-orm-patterns, postgresql-table-design, onion-architecture | security, typescript-expert | C8, C9 | none here; the it-tests (Step 7) apply the migrations to a throwaway DB | AC-23, 27, 28, 32, 35, 44, 45 (storage) |
| 3 | server (domain) | C `server/src/modules/eval/constants.ts` · C `…/eval/scoring.ts` · C `…/eval/helpers.ts` · C `…/eval/types.ts` · M `server/src/modules/reviews/helpers.ts` · M `server/src/modules/reviews/diff-loader.ts` · C `server/test/eval-scoring.test.ts` | **constants:** `MAX_CASE_DIFF_BYTES = 500 * 1024`, `RECENT_RUNS_LIMIT = 20`, user-facing error strings (AC-7, AC-10, AC-16 template, AC-22, AC-33, AC-42 template). **scoring.ts (pure):** `rangesOverlap(a, b)` (inclusive, `:77`); `scoreCase(expectations, grounded: Finding[], droppedCount)` → `{outcomes: EvalExpectationOutcome[], mustFindTotal, mustFindFound, mustNotFlagHit, unlabeled, returned, grounded, passed}`, with exact-string file compare, each expectation counted once, and a finding allowed to count for several expectations; `aggregateRun(results)` → `EvalMetrics` + `cost_usd`, over scored cases only (micro average, OQ-1), returning null ratios on zero denominators and null cost if any scored case cost is null; `runStatus(results)` → done / partial / failed (AC-41). **helpers.ts (pure):** `evalTaskLine(prTitle)` = `Review pull request "<title>". ` + `TASK_RULES`; `diffFiles(diff)` → `Set<path>`; `checkDiffText(text, parseDiff)` → 422 reason or ok (`Buffer.byteLength > MAX` → too large, 0 parsed files → not a diff); `expectationFromFinding(f, kind)`; `kindForDecision(acceptedAt, dismissedAt)`. **types.ts:** ports `EvalStore` (all repository methods of Step 4), `EvalDeps {store, parseDiff, llm(provider), now}`, internal `CaseSnapshot {case_id, name, input_diff, pr_title, pr_body, expectations}` and `StoredConfigSnapshot` (= `EvalConfigSnapshot` + per-skill `description`, `body`). **reviews/helpers.ts:** export `TASK_RULES`; `taskLine` output stays byte-identical. **diff-loader.ts:** extract the pure `prFilesToDiffText(files)`; `diffFromPrFiles` uses it, with behaviour unchanged | onion-architecture, unit-testing | security, typescript-expert | C1, C6 | `eval-scoring.test.ts`: <br>• AC-46 (10–12 vs 12–15 found; vs 13–15 and another file not) · AC-47 · AC-48 (3 findings → 1/1) · AC-49 (dropped on the lines → missed) · AC-50 (3/4 = 0.75) · AC-51 (1.0 → 0.5) · AC-52 (8/10 = 0.8) · AC-53 · AC-54 · AC-55 · AC-56 · AC-63 · AC-41 · AC-57 (null ratios). <br>• NFR-4: a generated 50 × 20 fixture scored by `aggregateRun(scoreCase…)` in < 200 ms (`performance.now`), duration logged. <br>• `evalTaskLine` contains `TASK_RULES` | AC-41, 46–57, 63, NFR-4 |
| 4 | server (infrastructure) | C `server/src/modules/eval/repository.ts` · M `server/src/platform/errors.ts` (`ConflictError`) | `EvalRepository implements EvalStore`. <br>**Cases:** `listCases(ws, agentId)` adds `last_result` from the agent's latest `done` run results, or `never_run`; `getCase`; `insertCase`; `updateCase`; `confirmCase`; `deleteCase`. Each write runs in one `db.transaction` that also runs `agents.eval_dataset_version + 1` (REC4; skipped for no-op confirm P1). <br>**Finding source:** `findingSource(ws, findingId)` → `{finding, review, pull, agent | null, patchFor(file) …, prFiles}`, workspace-scoped. <br>**Existing link:** `caseIdForFinding`. <br>**Runs:** <br>• `createRun(ws, agentId, config)`, one tx: count confirmed cases (0 → `ValidationError` AC-33); read the dataset version; insert `running` with `cases_snapshot`, `cases_total`; return `{runId, snapshot}`. A unique violation on the partial index becomes `ConflictError('An eval run of this agent is already in progress')`. <br>• `hasRunning(agentId)`. <br>• `recordResult(runId, position, result)` also bumps `cases_done`. <br>• `finishRun(runId, status, metrics, cost)`. <br>• `reapRunning()` → count. <br>• `listRuns(ws, agentId)` newest first. <br>• `getRun(ws, runId)` with results ordered by `position`. <br>• `dashboard(ws)`: latest run per agent + the newest 20. <br>A unique violation on `source_finding_id` becomes `ConflictError` with `details.existing_case_id`. Map rows to contract DTOs here (`expected_output` → `expectations`; `input_meta` → `pr_title` / `pr_body`; strip skill bodies from `config`) | drizzle-orm-patterns, onion-architecture, security | typescript-expert | C1, C4, C7, C8 | covered by Step 7 it-tests | AC-4, 5, 9, 13, 17, 20, 21, 23, 27, 29, 32, 33, 35, 43, 44, 45, 61, 74, 75 |
| 5 | server (application) | C `server/src/modules/eval/service.ts` · C `server/src/modules/eval/executor.ts` · C `server/test/eval-executor.test.ts` | **EvalService(deps)**: <br>• `createFromFinding(ws, findingId, {name})`: 404 → no agent or unknown agent: 422 (AC-10, Q4) → neither accepted nor dismissed: 422 → existing case: `ConflictError` + id (AC-9) → no `patch` for the file: 422 (AC-7) → text = `prFilesToDiffText(prFiles with patch)` → insert `confirmed + must_find` or `draft + must_not_flag` (AC-4/5/6). <br>• `createManual(ws, agentId, input)`: `checkDiffText` → 422 with `details.field = 'input_diff'` (AC-22) → every expectation file in `diffFiles` or 422 naming the file (AC-16) → insert confirmed (AC-21). <br>• `update(ws, id, input)` (AC-13/16), `confirm` (AC-17), `delete` (AC-20), `list`, `get`. <br>• `startRun(ws, agentId)`: 404 → confirmed > 0 else 422 → `hasRunning` → `ConflictError` (AC-35) → `deps.llm(provider)`, where `ConfigError` becomes `ValidationError(... Settings → API Keys)` (C5, AC-42) → build `StoredConfigSnapshot` (agent provider, model, system prompt, `version`, strategy, `effectiveSkills` with version and body; AC-28) → `store.createRun` → `void executor.execute(runId)` → `{run_id, status: 'running'}`. <br>• `listRuns` (+ trend of done runs, oldest → newest), `getRun`, `dashboard`, `reapStaleRuns`. <br>**EvalRunExecutor(deps).execute(runId, snapshot, config)**: for each snapshot case **sequentially**: `parseDiff(case.input_diff)` → `reviewPullRequest({systemPrompt, model, diff, llm, strategy, skills: config.skills.map(renderSkillBlock), prDescription: pr_body \|\| undefined, task: evalTaskLine(pr_title), sessionId: 'eval:<runId>:<i>'})`. There is no callers / repoMap / specs / intent (AC-30, Q1). Then `scoreCase` → `recordResult`. A throw records `status: 'error'` with the message and the loop continues (AC-40). At the end: `aggregateRun` + `runStatus` → `finishRun`. Any unexpected throw → `finishRun('failed')`. Scoring makes no LLM call (NFR-1) | onion-architecture, unit-testing | security, typescript-expert | C1, C2, C4, C5, C6, C7 | `eval-executor.test.ts` (unit, in-memory `EvalStore` fake, `MockLLMProvider`): <br>• AC-31: change the live case's expectation and the agent prompt after `startRun`; the run's result and metrics come from the snapshot. <br>• NFR-1: `calls.filter(completeStructured).length === cases` after finish (single-pass). <br>• AC-41 mix through the executor | AC-4–10, 13, 16, 17, 20–23, 26 (data), 27–33, 35, 40–42, 44, 56, 63, NFR-1, NFR-2 |
| 6 | server (HTTP + wiring) | C `server/src/modules/eval/routes.ts` · M `server/src/modules/index.ts` · M `server/src/platform/container.ts` · M `server/src/app.ts` · M `server/src/modules/reviews/repository/review.repo.ts` · M `server/src/modules/reviews/repository.ts` · M `server/src/modules/reviews/helpers.ts` · M `server/src/modules/reviews/service.ts` | **Routes** (each: zod `params` / `body` / `response`, `getContext`, one service call): <br>• `GET /agents/:id/eval-cases` → `EvalCaseList` <br>• `POST /agents/:id/eval-cases` (`EvalCaseInput`) → `EvalCase` <br>• `POST /findings/:id/eval-case` (`EvalCaseFromFinding`) → `EvalCase` <br>• `GET` / `PUT` (`EvalCaseUpdate`) / `DELETE /eval-cases/:id` <br>• `POST /eval-cases/:id/confirm` <br>• `POST /agents/:id/eval-runs` → `EvalRunStart` <br>• `GET /agents/:id/eval-runs` → `EvalAgentRuns` <br>• `GET /eval-runs/:id` → `EvalRunRecord` <br>• `GET /eval/dashboard` → `EvalDashboard` <br>**Container:** `get evalService()` wires `new EvalRepository(db)`, `parseDiff: parseUnifiedDiff`, `llm: (p) => this.llm(p)`, `agents: agentsRepo` (`getById`, `effectiveSkills`), `now: () => new Date()`. Register `eval` in `modules/index.ts`. **app.ts:** after `reapStaleRuns`, the same try/catch with `container.evalService.reapStaleRuns()` (AC-43). **reviews:** `reviewsForPull` LEFT JOINs `eval_cases` on `source_finding_id` and returns `evalCaseId` per finding; `findingRowToDto(row, evalCaseId?)` sets `eval_case_id` (REC1) | fastify-best-practices, onion-architecture, drizzle-orm-patterns, security | typescript-expert | C1–C4, C7 | Step 7 | AC-8 (data), 11, 15, 43, NFR-3, all routes |
| 7 | server (tests + script) | C `server/test/eval.it.test.ts` · C `server/test/eval-verify.it.test.ts` · C `server/test/eval-contracts-mirror.test.ts` · C `server/test/helpers/tree-compare.ts` · C `server/test/eval-spec-exists.test.ts` · M `server/package.json` | **`eval.it.test.ts`** (Testcontainers; own `openai` agent C19; a PR with `pr_files` patches and one null patch; reviews and findings inserted directly; a second workspace for AC-11; a test-local `class FlakyLLM implements LLMProvider` that fails on the n-th call or waits on a deferred; `waitForEvalRun` polls `GET /eval-runs/:id`): one `it` per Verify line, listed under ACs. <br>**`eval-verify.it.test.ts`** (AC-85/86): migrations through `startPg`, then each eval route gives a 2xx using `MockLLMProvider`; skipped without Docker. <br>**`tree-compare.ts`:** `compareTrees(a, b)` → list of differing relative paths (byte compare). <br>**`eval-contracts-mirror.test.ts`:** (AC-83) `compareTrees(server/src/vendor/shared, client/src/vendor/shared)` is empty, and on two `mkdtemp` trees that differ by one byte it reports that file. <br>**`eval-spec-exists.test.ts`:** (AC-84) `existsSync(<repo>/specs/SPEC-03-eval-pipeline.md)`. <br>**package.json** `scripts`: <br>`"verify:l06": "vitest run test/eval-scoring.test.ts test/eval-executor.test.ts test/eval-contracts-mirror.test.ts test/eval-spec-exists.test.ts test/eval-verify.it.test.ts"` | unit-testing, security | typescript-expert | C10, C19, C20 | (the tests themselves) | AC-4–7, 9–11, 13, 15–17, 20–23, 27–30, 32, 33, 35, 40, 42–45, 80–86, NFR-2, NFR-3, NFR-7 |
| 8 | server (docs) | M `server/README.md` | API map rows for the eval routes; module map `eval` | — | — | — | — | technical |
| 9 | client (data + domain) | C `client/src/lib/hooks/eval.ts` · C `client/src/lib/hooks/eval.test.tsx` · M `client/src/lib/hooks/index.ts` · M `client/src/lib/hooks/reviews.ts` (no change in behaviour; only if a key export is needed) · C `client/src/lib/eval.ts` · C `client/src/lib/eval.test.ts` · C `client/src/lib/line-diff.ts` · C `client/src/lib/line-diff.test.ts` · M `…/VersionsTab/helpers.ts` · M `…/VersionsTab/helpers.test.ts` · M `…/VersionsTab/VersionsTab.tsx` | **hooks** (keys `['eval', …]`): <br>• queries: `useAgentEvalCases(agentId)`, `useEvalCase(id)`, `useAgentEvalRuns(agentId)`, `useEvalRun(id)`, `useEvalDashboard()`. Runs and dashboard use `refetchInterval: (q) => anyRunning(q.state.data) ? EVAL_POLL_MS : false` with `EVAL_POLL_MS = 3000` (AC-38/39). <br>• mutations: `useCreateEvalCase`, `useCreateEvalCaseFromFinding` (also invalidates `['reviews']`), `useUpdateEvalCase`, `useConfirmEvalCase`, `useDeleteEvalCase`, `useStartEvalRun`; each invalidates `['eval']`. <br>**lib/eval.ts (pure):** `formatPct(v)` (null → "—"); `deltaPt(newer, older)` → `"+4pt"` / `"−2pt"` / `"0pt"`; `previousDone(runs, run)`; `latestDone(runs)`; `metricDrops(latest, prev)` → `[{metric, pts}]` (AC-69); `progressLabel(run)` → `{done, total}`; `isRunning`; `expectationKinds(case)`; `parseExpectationsText(text)` → `{ok, value} \| {ok: false, kind: 'json' \| 'schema', message, path}` using the runtime `EvalExpectations` from `@devdigest/shared`. **line-diff:** move `lineDiff`, `DiffLine` and `DiffKind` and their tests unchanged; VersionsTab imports them from `@/lib/line-diff` | frontend-ui-architecture, react-best-practices, react-testing-library, unit-testing | security, typescript-expert | C12, C17 | `eval.test.ts`: `formatPct(null)` "—"; `deltaPt(0.82, 0.78)` "+4pt"; `metricDrops` 0.93 → 0.91 gives precision 2; `parseExpectationsText` cases from AC-14. `eval.test.tsx` (renderHook + `vi.mock('@/lib/api')` + fake timers): a running run is refetched within 5 s (AC-38). `line-diff.test.ts`: moved cases | AC-14 (logic), 38, 57, 64, 66, 69 (logic) |
| 10 | client (PR finding → case) | M `…/pulls/[number]/_components/FindingCard/FindingCard.tsx` + `FindingCard.test.tsx` · M `…/FindingsPanel/FindingsPanel.tsx` · M `…/ReviewRunAccordion/ReviewRunAccordion.tsx` · M `…/DiffTab/DiffTab.tsx` · C `…/pulls/[number]/_components/EvalCaseFromFindingDialog/` (`EvalCaseFromFindingDialog.tsx`, `EvalCaseFromFindingDialog.test.tsx`, `helpers.ts`) · M `client/messages/en/prReview.json` | `FindingCard` gets `evalOwner?: {agentId: string, agentName: string} \| null`. `ReviewRunAccordion` → `FindingsPanel` → `FindingCard` pass it from the review (`agent_id` + `agent_name`; a missing name → null, Q4). `DiffTab` passes it from the finding's review. Action states: <br>• `f.eval_case_id` → link "Open eval case" to `/agents/<agentId>?tab=evals&case=<id>` (AC-8) <br>• `evalOwner == null` → disabled + hint AC-10 <br>• neither accepted nor dismissed → disabled + hint "Accept or dismiss the finding first" (AC-2) <br>• otherwise enabled (AC-1) <br>Click opens `EvalCaseFromFindingDialog` (AC-3): editable name prefilled from the title; kind (`must_find` / `must_not_flag` from `helpers.kindFor(f)`), file, lines and agent name shown as text; Save → `useCreateEvalCaseFromFinding`. A server 422 / 409 message is shown in the dialog (AC-7 / AC-10 text from the server). All finding text is plain text (C14) | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security, typescript-expert | C12–C14, C17, C21 | `FindingCard.test.tsx`: AC-1 (accepted and dismissed → enabled), AC-2, AC-8 (link href). `EvalCaseFromFindingDialog.test.tsx`: AC-3 (must_find / must_not_flag, file and lines), a server error message is rendered, AC-24 (a title holding `<img …>` stays text) | AC-1, 2, 3, 7 (UI), 8, 10 (UI), 24 |
| 11 | client (agent editor Evals tab + case editor) | M `client/src/app/agents/[id]/page.tsx` · C `client/src/app/agents/[id]/page.test.tsx` · M `…/AgentEditor/constants.ts` · M `…/AgentEditor/AgentEditor.tsx` · C `…/AgentEditor/_components/EvalsTab/` (`EvalsTab.tsx`, `CaseRow.tsx`, `helpers.ts`, `styles.ts`, `EvalsTab.test.tsx`) · C `…/AgentEditor/_components/EvalCaseEditor/` (`EvalCaseEditor.tsx`, `EvalCaseEditor.test.tsx`, `styles.ts`) · C `client/src/components/eval/RunEvalControl/` (`RunEvalControl.tsx`, `RunEvalControl.test.tsx`) · C `client/src/components/eval/RunProgress/RunProgress.tsx` · M `client/messages/en/eval.json` | **Tabs:** add `{key: 'evals', labelKey: 'editor.tabs.evals', icon: 'FlaskConical'}` to `TABS` and `'evals'` to `VALID_TABS` (C15). The page reads `case` from the URL and passes it on. <br>**EvalsTab:** <br>• metric cards of the latest done run (`MetricCard`, `formatPct`, cases passed / total) <br>• "View full dashboard →" link to `/eval/agents/<id>` <br>• `RunEvalControl` <br>• "New eval case" <br>• rows: name, a kind badge (text `must_find` / `must_not_flag`), a status badge (draft / confirmed; AC-18), last result as text (AC-61), Edit, Delete (confirm `Modal` before `useDeleteEvalCase`; AC-19), Confirm on drafts (AC-17) <br>• empty state with the AC-25 text plus New eval case <br>**EvalCaseEditor** (`?case=<id>` or `?case=new`): name; diff, PR title and body (editable for new, read-only `<pre>` for existing); expectations JSON `<textarea>` with a "valid JSON" / "invalid JSON" indicator and the schema error + path; Save disabled while invalid (AC-12/14); notes; a server 422 with `details.field = 'input_diff'` is shown next to the diff (AC-22); the AC-16 message is shown next to the JSON. <br>**RunEvalControl** (`agentId`): <br>• disabled + "Add or confirm a case first" when there are 0 confirmed cases (AC-34) <br>• disabled while the latest run is running (AC-36) <br>• click → confirmation `Modal`: "{n} cases" + `formatCost(lastRun?.cost_usd)` (AC-26) <br>• confirm → `useStartEvalRun`; the server 4xx message is shown (AC-42) <br>• `RunProgress` "k/N cases" while running (AC-37/39) <br>The control lives in `src/components/eval/` because it has two consumers: the Evals tab and the agent eval page | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security, typescript-expert | C12–C15, C17, C21 | `page.test.tsx` (mocks `next/navigation` and the agent hooks): `?tab=evals` renders EvalsTab, not Config (AC-79). `EvalsTab.test.tsx`: AC-18, AC-19, AC-25, AC-61 (4 rows, 4 statuses as text). `EvalCaseEditor.test.tsx`: AC-12, AC-14 (three bad inputs), a 422 diff message next to the diff field (AC-22 UI), AC-24 (`<img>` body stays text). `RunEvalControl.test.tsx`: AC-26 ("8 cases", cost or "—"), AC-34, AC-36, AC-37 ("3/8 cases"), AC-39 (fresh mount with a running run) | AC-12, 14, 16 (UI), 17, 18, 19, 21, 22 (UI), 24, 25, 26, 34, 36, 37, 39, 42 (UI), 61, 79 |
| 12 | client (Eval Dashboard + agent eval page + nav) | C `client/src/app/eval/page.tsx` · C `client/src/app/eval/_components/EvalDashboard/` (`EvalDashboard.tsx`, `AgentCard.tsx`, `RecentRunsTable.tsx`, `styles.ts`, `EvalDashboard.test.tsx`) · C `client/src/app/eval/agents/[id]/page.tsx` · C `client/src/app/eval/agents/[id]/_components/AgentEvalView/` (`AgentEvalView.tsx`, `MetricCards.tsx`, `TrendChart.tsx`, `RunHistoryTable.tsx`, `CompareDialog.tsx`, `RunDetail.tsx`, `RegressionBanner.tsx`, `helpers.ts`, `styles.ts`, `AgentEvalView.test.tsx`, `CompareDialog.test.tsx`, `RunDetail.test.tsx`) · M `client/src/vendor/ui/nav.ts` · M `client/src/components/app-shell/Sidebar.test.tsx` · M `client/messages/en/eval.json` | **nav.ts:** add `{key: 'eval', label: 'Eval Dashboard', icon: 'Gauge', href: '/eval'}` to the SKILLS LAB group (C16, AC-73). <br>**`/eval`:** loading; error + Retry (AC-78); empty state + Agents link (AC-77); one card per agent with a run: name, model, `v{prompt_version}`, run time, passed / total, recall, precision, CITE, plus `RunProgress` when running (AC-37/74); recent runs table of up to 20 with agent, time, version, status text, three metrics and passed (AC-75). A card opens `/eval/agents/<id>` (AC-76). <br>**`/eval/agents/[id]`:** <br>• "All agents" link <br>• `RunEvalControl` <br>• `RegressionBanner` from `metricDrops` (AC-69) <br>• `MetricCards` with `deltaPt` vs the previous done run (AC-76) <br>• `TrendChart` (`LineChart` over `trend`) <br>• `RunHistoryTable` newest first with columns time, status, model, prompt version, dataset version, recall, precision, CITE, passed, cost (AC-62); "k/N scored" for partial runs (AC-58); row checkboxes; Compare enabled only with exactly 2 selected (AC-65) <br>• `CompareDialog`: older → newer for recall / precision / CITE / cost with the delta (AC-66); a system-prompt `lineDiff` with +/− markers and text spans (AC-67); each run's model, prompt version and dataset version (AC-68) <br>• `RunDetail` (`?run=<id>`, `useEvalRun`): per case its expectations with found / missed / hit as text, findings, invalid citations with reasons, and the error message (AC-60) <br>All values come from `lib/eval.ts` helpers; untrusted text is rendered as text | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security, typescript-expert | C12–C14, C16, C17, C21 | `Sidebar.test.tsx`: the item renders and is active on `/eval` (AC-73). `EvalDashboard.test.tsx`: AC-37, AC-74, AC-75 (25 → 20), AC-77, AC-78. `AgentEvalView.test.tsx`: AC-57, AC-58, AC-59, AC-62, AC-64, AC-65, AC-69, AC-76. `CompareDialog.test.tsx`: AC-66, AC-67, AC-68, AC-24 (a prompt holding `<img>` stays text). `RunDetail.test.tsx`: AC-60 | AC-37, 57–60, 62, 64–69, 73–78 |
| 13 | client (docs) | M `client/README.md` | UI route map: `/eval`, `/eval/agents/[id]`, `/agents/[id]?tab=evals&case=`; the APIs each route uses | — | — | — | — | technical |
| G1 | process (user) | dev DB | **Migration gate.** Applying 0014 / 0015 to the dev DB (`pnpm db:migrate` or `./scripts/dev.sh`) needs explicit user approval after reading the SQL. Check first: `select count(*) from eval_cases` and `from eval_runs` must be 0, because 0015 adds `NOT NULL` columns without defaults | — | — | C8 | — | technical |
| D1–D4 | process (user / main session) | the feature PR | **D1:** sensitivity demo (AC-70, AC-71) and ≥ 8 confirmed cases created through the UI (AC-72), recorded in the PR. **D2:** paste the NFR-4 timing from `eval-scoring.test.ts` into the PR. **D3:** inspection of AC-81, AC-82, NFR-5, NFR-6. **D4:** `/pr-self-review`, then commit, push and PR at the user's request | — | — | root `CLAUDE.md` | inspection / demo | AC-70, 71, 72, 81, 82, NFR-4, NFR-5, NFR-6 |

### Skill rules per step
- **Step 1 · zod:**
  - export every schema with its `z.infer` type;
  - use `z.enum` for kinds and statuses;
  - compose with `.extend()` (`EvalCaseList` item, `EvalExpectationOutcome`, `EvalRunRecord`, `FindingRecord`), not by
    copying fields;
  - the `start_line ≤ end_line` rule is a `.superRefine` that sets `path: ['end_line']`, so AC-15 can report the field
    path;
  - use `.nullable()` for values the server always sends, and `.nullish()` only for `eval_case_id`, where old
    responses may lack it;
  - contracts hold no DB names (no `expected_output` or `input_meta`).
- **Step 2 · drizzle-orm-patterns:**
  - write FKs as `references(() => table.col, { onDelete })`;
  - build the partial unique index with `uniqueIndex(...).on(t.agentId).where(sql\`status = 'running'\`)`;
  - run `pnpm db:generate` twice (C9) and never hand-edit generated SQL.
- **Step 2 · postgresql-table-design:**
  - index every FK column (`agent_id`, `run_id`, `source_finding_id`);
  - use `timestamptz`;
  - statuses are `text`, not `CREATE TYPE … ENUM`, because the set may grow (the skill's "Enums" rule);
  - ratios use `double precision`;
  - `UNIQUE` on a nullable `source_finding_id` allows many NULLs, which is intended (manual cases).
- **Step 2 · onion-architecture:** `db/schema/**` is infrastructure, and only `repository.ts` imports it.
- **Step 3 · onion-architecture:**
  - `scoring.ts` and `helpers.ts` have no I/O, no `Date.now()` and no imports from outer rings;
  - `parseDiff` comes in as a parameter;
  - `types.ts` declares the ports, not `repository.ts`;
  - the `taskLine` / `diffFromPrFiles` refactors change no behaviour.
- **Step 3 · unit-testing:**
  - no Docker;
  - fixtures as plain objects;
  - an expected-behaviour comment before every `expect`;
  - no snapshots;
  - the NFR-4 timing uses `performance.now()` deltas, not a frozen clock;
  - no `Date.now()` in fixtures.
- **Step 4 · drizzle-orm-patterns:**
  - a case write and its dataset-version bump run in the same `db.transaction`;
  - `createRun`'s count + insert run in one tx;
  - catch Postgres `23505` and map it by constraint name to `ConflictError`;
  - `.returning()` rows are mapped to DTOs before they leave the file.
- **Step 4 · onion-architecture:**
  - `EvalRepository implements EvalStore`;
  - no `*Row` types leak out;
  - it never imports another module's repository (use direct table queries, or `agentsRepo` through the service deps).
- **Step 4 · security:**
  - every query of a case, run or finding filters by `workspaceId` (C7);
  - IDs only go into parameterised Drizzle queries, never into `sql` string concatenation.
- **Step 5 · onion-architecture:**
  - the service and the executor take `EvalDeps` / `EvalStore` + the agents functions, not `Container`;
  - throw only `AppError` subclasses;
  - importing `reviewPullRequest` / `renderSkillBlock` from `@devdigest/reviewer-core` is allowed (domain);
  - `now` is injected.
- **Step 5 · unit-testing:**
  - an in-memory fake that `implements EvalStore` (no casts);
  - the LLM only through `MockLLMProvider` or a class that `implements LLMProvider`;
  - restore mocks in `afterEach`;
  - one behaviour per `it`.
- **Step 6 · fastify-best-practices:**
  - schema-first `params` / `body` / `response` on every route;
  - async handlers return the DTO;
  - no `reply.code` for domain errors;
  - the plugin is registered once in `modules/index.ts`.
- **Step 6 · onion-architecture:**
  - `routes.ts` imports no Drizzle;
  - `Container` is the only place where `parseUnifiedDiff` meets the service;
  - the reaper call stays inside the existing non-fatal try/catch style.
- **Step 6 · drizzle-orm-patterns:** `reviewsForPull` uses
  `leftJoin(t.evalCases, eq(t.evalCases.sourceFindingId, t.findings.id))` and selects only `evalCases.id`.
- **Step 6 · security:**
  - `IdParams` validates every `:id`;
  - a resource from another workspace gives 404;
  - error bodies come only from the global handler;
  - logs never contain diff, PR text or prompts.
- **Step 7 · unit-testing** (the plain `*.test.ts` files):
  - `mkdtemp` for the tree-compare negative case, removed in `afterEach`;
  - no network;
  - no API key read.
- **Step 7 · security:**
  - the AC-11 test calls every eval route with IDs from a second workspace;
  - the NFR-3 test sends malformed bodies to every write route and expects 422, never 500.
- **Step 9 · frontend-ui-architecture:**
  - `lib/eval.ts` and `lib/line-diff.ts` are promoted because each has ≥ 2 consumers (the Evals tab plus the agent
    eval page; VersionsTab plus Compare);
  - hooks are a per-domain file with keys going from generic to specific (`['eval','runs',agentId]`);
  - invalidation lives inside the mutation definitions.
- **Step 9 · react-best-practices:**
  - `refetchInterval` is derived from query data, not from a `useState` copy;
  - no effects for polling.
- **Step 9 · react-testing-library / unit-testing:**
  - `renderHook` with a fresh `QueryClient` per test;
  - `vi.useFakeTimers()` restored with `vi.useRealTimers()` in `afterEach`;
  - mock only `@/lib/api`.
- **Steps 10–12 · frontend-ui-architecture:**
  - route-local components go in `_components/<Name>/` with their tests;
  - the only cross-route UI is `src/components/eval/{RunEvalControl,RunProgress}`, which takes data via hooks inside
    and IDs via props;
  - business rules (deltas, drops, kinds, progress) come from `lib/eval.ts`, never inline in JSX;
  - pages stay thin;
  - feature folders never import each other, so the PR route does not import from `/agents` or `/eval`.
- **Steps 10–12 · react-best-practices:**
  - URL state in search params (`tab`, `case`, `run`);
  - Compare selection is local state in `RunHistoryTable`;
  - server data is never copied into `useState`, except the editor's JSON / name drafts, which are initialised from
    the server once;
  - stable `key`s are IDs.
- **Steps 10–12 · next-best-practices:**
  - `"use client"` on interactive components;
  - new pages are client pages that read `useParams` / `useSearchParams`, like `agents/[id]/page.tsx`;
  - after adding routes, a stale `.next` can fail typecheck with `does not satisfy the constraint 'AppRoutes'`
    (`client/CLAUDE.md`).
- **Steps 10–12 · react-testing-library:**
  - query by role or text;
  - `fireEvent` (C17);
  - `findBy` for async;
  - assert what the user sees ("3/8 cases", "+4pt", "—"), never hook calls;
  - for `Textarea` from the kit, wrap it in `role="group"` with an `aria-label`, because the kit drops `aria-*`
    (`client/INSIGHTS.md` → "`@devdigest/ui` `Textarea` and `Toggle` drop `aria-*` props").

Routing note: `unit-testing` has no row in `routing.md`. It is assigned to `*.test.ts` steps through the discovery
rule. "routing table needs a row for `unit-testing`" stays a **pending user decision** for the main session
(`.claude/**`). It is not a plan step.

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| G0 | user | G0 | spec, designs, plan | — | 0 |
| WS1 | implementer | 1 | `server/src/vendor/shared/contracts/{knowledge,eval-ci,review-api}.ts`, `client/src/vendor/shared/contracts/{knowledge,eval-ci,review-api}.ts`, `server/test/contracts.test.ts` | G0 | 1 |
| WS2 | implementer | 2–8 | `server/src/db/schema/{eval,agents}.ts`, new `server/src/db/migrations/0014_*`, `0015_*` + generator-written `meta/*`, `server/src/modules/eval/**`, `server/src/modules/reviews/{helpers,diff-loader,service,repository}.ts`, `server/src/modules/reviews/repository/review.repo.ts`, `server/src/modules/index.ts`, `server/src/platform/{container,errors}.ts`, `server/src/app.ts`, `server/test/eval*.ts`, `server/test/helpers/tree-compare.ts`, `server/package.json`, `server/README.md` | WS1 | 2 |
| WS3 | implementer | 9–13 | `client/src/lib/{eval,eval.test,line-diff,line-diff.test}.ts`, `client/src/lib/hooks/{eval.ts,eval.test.tsx,index.ts,reviews.ts}`, `client/src/app/skills/[id]/…/VersionsTab/{helpers,helpers.test,VersionsTab}.ts(x)`, `client/src/app/repos/[repoId]/pulls/[number]/_components/{FindingCard,FindingsPanel,ReviewRunAccordion,DiffTab,EvalCaseFromFindingDialog}/**`, `client/src/app/agents/[id]/**`, `client/src/app/eval/**`, `client/src/components/eval/**`, `client/src/components/app-shell/Sidebar.test.tsx`, `client/src/vendor/ui/nav.ts`, `client/messages/en/{eval,prReview}.json`, `client/README.md` | WS1 | 2 |
| Integration | main session | Verification 1–9 | — | WS1, WS2, WS3 | 3 |
| G1 | user | migration gate | dev DB | Integration | 4 |
| Delivery | user / main session | D1–D4 | PR | G1 | 5 |

WS2 and WS3 run in different packages. After WS1 they share no alias link: the client only reads
`client/src/vendor/shared`, which WS1 finished.

**Stream briefs (for `implementer`, stream mode):**
- **WS1 brief:**
  - Plan `specs/plans/spec-03-eval-pipeline.md · WS1`, Step 1 only.
  - Owned elsewhere: everything in the WS2 and WS3 rows.
  - Load `zod` rules from this plan; read root, server and client `CLAUDE.md` plus `INSIGHTS.md`.
  - Edit the server copy, then copy it byte-for-byte to the client.
  - Checks: `diff -r server/src/vendor/shared client/src/vendor/shared` (empty);
    `cd server && pnpm typecheck && pnpm exec vitest run contracts`; `cd client && pnpm typecheck`;
    `cd reviewer-core && npm run typecheck`.
  - Expect server typecheck to pass with the reshaped `EvalRun`: no `src/` file uses it, and only
    `test/contracts.test.ts` does.
- **WS2 brief:**
  - Plan `… · WS2`, Steps 2–8.
  - Owned elsewhere: WS1 files (read only) and all of `client/**`.
  - Read `server/CLAUDE.md`, `server/INSIGHTS.md` and root `INSIGHTS.md`.
  - Migrations: two `pnpm db:generate` runs, exactly as in Step 2. If a "rename?" prompt appears, stop and report
    (C9, R1). **Never** `db:migrate` or `dev.sh`. Paste both SQL files into the report.
  - Checks: `cd server && pnpm typecheck`; `pnpm exec vitest run eval-scoring eval-executor eval-contracts-mirror
    eval-spec-exists contracts reviews-helpers`; `pnpm exec vitest run eval.it eval-verify.it` (Docker; allowed, it
    uses a throwaway DB); `pnpm verify:l06`.
- **WS3 brief:**
  - Plan `… · WS3`, Steps 9–13.
  - Owned elsewhere: WS1 files (read only) and all of `server/**`.
  - Read `client/CLAUDE.md`, `client/INSIGHTS.md`, root `INSIGHTS.md` and `TESTING.md`.
  - The API is not running. Build against the contracts and mock hooks / `@/lib/api` in tests.
  - Checks: `cd client && pnpm typecheck`; `pnpm exec vitest run eval line-diff FindingCard EvalCaseFromFinding
    EvalsTab EvalCaseEditor RunEvalControl EvalDashboard AgentEvalView CompareDialog RunDetail Sidebar VersionsTab
    page` (filter by name, C17).

**Single-agent alternative** (not chosen): one implementer runs Steps 1–13 in order after G0, then Integration.

### Contract changes
- **Reshaped, in both copies:**
  - `EvalCase` (knowledge.ts) and `EvalRun` (knowledge.ts, now the run record);
  - `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` (eval-ci.ts);
  - `EvalPerTrace` is removed.
  - Consumers: only `server/test/contracts.test.ts` (updated in Step 1). The client does not use them outside
    `vendor/`.
- **New, in both copies:** `EvalExpectationKind`, `EvalExpectation`, `EvalExpectations`, `EvalCaseStatus`,
  `EvalSkillSnapshot`, `EvalConfigSnapshot`, `EvalMetrics`, `EvalRunStatus`, `EvalCaseUpdate`, `EvalCaseFromFinding`,
  `EvalCaseResult`, `EvalCaseList`, `EvalExpectationOutcome`, `EvalRunStart`, `EvalAgentRuns`.
- **Changed:** `FindingRecord` + `eval_case_id` (nullish).
  - Consumers: server `findingRowToDto`, client `FindingCard`.
  - `mcp/` re-declares its own shapes and strips unknown keys (root INSIGHTS), and `server/test/mcp-bridge.it.test.ts`
    covers it in Verification 4.
- **Unchanged:** `PluginEvalCase`.

### Migrations
- Needed: **yes**. Two generated files, `0014_*.sql` (removals) and `0015_*.sql` (additions), from
  `server/src/db/schema/{eval,agents}.ts`.
- Expected SQL shape:
  - **0014:** `ALTER TABLE "eval_runs" DROP CONSTRAINT "eval_runs_case_id_eval_cases_id_fk"`, then `DROP COLUMN`
    `case_id`, `actual_output`, `pass`, `duration_ms`.
  - **0015:**
    - `ALTER TABLE "agents" ADD COLUMN "eval_dataset_version" integer DEFAULT 0 NOT NULL`;
    - `ALTER TABLE "eval_cases" ADD COLUMN …` (`agent_id`, `status`, `source_finding_id`, `created_at`,
      `updated_at`) + FKs + indexes;
    - `ALTER TABLE "eval_runs" ADD COLUMN …` + FKs + `CREATE UNIQUE INDEX … WHERE status = 'running'`;
    - `CREATE TABLE "eval_run_results" …`.
- ⚠ **Generate only.** Applying them to the dev DB is user gate G1. The it-tests apply them to throwaway containers,
  which `server/CLAUDE.md` allows.

### Verification (Integration step, main session, run in this order)
1. `diff -r server/src/vendor/shared client/src/vendor/shared`: empty (C11, NFR-7).
2. `cd reviewer-core && npm run typecheck && npm test`: the alias dependent of the shared contracts still compiles;
   the engine is unchanged.
3. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`: server unit suite, including
   scoring, executor, mirror and spec checks.
4. `cd server && pnpm exec vitest run .it.test`: every integration suite (Docker), including `eval.it`,
   `eval-verify.it`, `mcp-bridge.it` and `reviews.it` (REC1 join).
5. `cd server && env -u OPENAI_API_KEY -u OPENROUTER_API_KEY -u ANTHROPIC_API_KEY pnpm verify:l06`: exits 0 with no
   LLM key (AC-80). Repeat with Docker stopped and see `eval-verify.it` reported as skipped (AC-86).
6. `cd client && pnpm typecheck && pnpm test`: client suite.
7. `cd client && pnpm build`: proves Next resolves the runtime `EvalExpectations` import from `vendor/shared` (R2).
8. `git status --short server/src/db/migrations`: only new `0014_*` / `0015_*` files and generator changes in
   `meta/`; no existing `.sql` modified (C8).
9. Onion grep (`onion-architecture` checklist):
   `grep -lE "drizzle-orm|db/schema|db/client" server/src/modules/eval/{routes,service,executor,scoring,helpers,types}.ts`
   and `grep -l "from 'fastify'" server/src/modules/eval/{service,executor,repository,scoring,helpers}.ts` both print
   nothing.

### Acceptance criteria (definition of done)
Test names are `describe › it` in the files named. Server integration = `server/test/eval.it.test.ts`.
- AC-1, AC-2, AC-8 (UI): `FindingCard.test.tsx` › "Turn into eval case" enabled for accepted and for dismissed;
  disabled with hint when untouched; "Open eval case" links to the case.
- AC-3: `EvalCaseFromFindingDialog.test.tsx` › prefilled kind, file and lines.
- AC-4, 5, 6, 7, 9, 10: integration › from-finding: confirmed must_find; draft must_not_flag; diff frozen after
  `pr_files` change; null patch 422; second request 409 + id; agent-less 422; deleted agent 422 (Q4).
- AC-8 (data): integration › `GET /pulls/:id/reviews` returns `eval_case_id` on the source finding.
- AC-11: integration › every eval route with second-workspace IDs → 404.
- AC-12, 14, 22 (UI), 24: `EvalCaseEditor.test.tsx`. AC-24 also in `EvalCaseFromFindingDialog.test.tsx` and
  `CompareDialog.test.tsx`.
- AC-13, 15, 16, 17, 20, 21, 22, 23: integration › update round-trip; invalid payload 422 with path; file not in diff
  422; confirm; delete; manual create; 600 KB and non-diff 422; dataset version n → n+4.
- AC-18, 19, 25, 61: `EvalsTab.test.tsx`.
- AC-26, 34, 36, 37 (tab), 39: `RunEvalControl.test.tsx`. AC-37 (dashboard): `EvalDashboard.test.tsx`.
- AC-27, 28, 29, 30, 32, 33, 35, 40, 42, 44, 45: integration › snapshot = confirmed + dataset version; config
  snapshot fields; 3 confirmed + 1 draft → 3; prompt has the case diff and no repo map / callers; deleted case still
  listed; only drafts 422; second run 409; failure on case 2 of 3; no key → 4xx naming "Settings → API Keys" and no
  run; all five values with null cost; agent delete → cases and runs 404.
- AC-31: `eval-executor.test.ts` › edits after start leave results unchanged.
- AC-38: `client/src/lib/hooks/eval.test.tsx` › refetch within 5 s.
- AC-41, 46–57 (server), 63, NFR-4: `eval-scoring.test.ts`.
- AC-43: integration › running row failed after `buildApp`.
- AC-57 (UI), 58, 59, 62, 64, 65, 69, 76: `AgentEvalView.test.tsx`.
- AC-60: `RunDetail.test.tsx`.
- AC-66, 67, 68: `CompareDialog.test.tsx`.
- AC-70, 71, 72: manual demonstration by the user, recorded in the PR (D1).
- AC-73: `Sidebar.test.tsx`.
- AC-74, 75, 77, 78: `EvalDashboard.test.tsx`.
- AC-79: `client/src/app/agents/[id]/page.test.tsx`.
- AC-80, 86: Verification 5.
- AC-81, 82: inspection of `server/package.json` `verify:l06` (D3).
- AC-83: `eval-contracts-mirror.test.ts`.
- AC-84: `eval-spec-exists.test.ts`.
- AC-85: `eval-verify.it.test.ts`.
- NFR-1: `eval-executor.test.ts` › LLM calls = cases.
- NFR-2: integration › a 3-case single-pass run records 3 `completeStructured` calls.
- NFR-3: integration › malformed bodies → 422 on every write route.
- NFR-5, NFR-6: inspection (D3).
- NFR-7: Verification 1 + AC-83.
- technical: Verification 2, 3, 6, 7, 8, 9 green; G0 and G1 respected.

### Out of scope (other agents or the user)
- Spec changes: the user / caller.
- Architecture review and security review: separate agents.
- `/pr-self-review`, commit, push and applying migrations: the user (G0, G1, D4).
- The `routing.md` `unit-testing` row: pending user decision (main session, `.claude/**`).
- Seeding eval cases, skill-owned cases, cancelling runs, and mockup-only items (spec Non-goals `:31–43`).

### Risks / open questions
- **R1:** drizzle-kit can still prompt (for example over the dropped FK). Then WS2 stops and reports. The fallback is
  for the user to run `pnpm db:generate` interactively and answer "create column".
- **R2:** the client imports a zod runtime schema from `vendor/shared` for the first time. The existing client code
  imports only types. If `pnpm build` cannot resolve the `.js` import specifiers inside `vendor/shared`, WS3
  validates expectations with a client-local schema. That copy would then have to match the contract, so record it
  as an insight.
- **R3:** 0015 adds `NOT NULL` columns without defaults to `eval_cases` / `eval_runs`. It fails on a dev DB that holds
  rows in them. They are unused today, so G1 checks the counts first.
- **R4:** the agent strategy `map-reduce` can make several LLM calls per case. NFR-2 counts one review per case
  (OQ-13), and its test uses single-pass.
- **R5:** a fire-and-forget executor keeps running after an integration test ends. Every test that starts a run waits
  for a terminal status before teardown, otherwise the pool closes mid-write.
- **R6:** P1 and P2 are planner defaults; the user confirms or overrides them when approving.

### Candidate insights (for the caller to record via engineering-insights)
- drizzle-kit `generate` prompts interactively when one table both loses and gains columns. Split such changes into a
  removals-only migration and an additions migration so a non-interactive agent can generate them. Route to
  `server/INSIGHTS.md` once it is verified in WS2.
- The client had never imported zod runtime schemas from `vendor/shared`. The result of Verification 7 is worth
  recording either way. Route to `client/INSIGHTS.md`.