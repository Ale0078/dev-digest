# Implementation Plan: SPEC-04 Export to CI (minimal first iteration)

**Goal:** An agent author exports an OpenRouter reviewer agent to GitHub Actions through a 4-step wizard. The export is a `devdigest/ci` PR or a zip of the bundle. The studio pulls CI results from the Actions API on Refresh and stores them as `agent_runs` with `source='ci'`. Those runs show on a CI Runs page and on the agent's CI tab, next to the installations and the "Fail CI on" gate.
**Requirements source:** `specs/SPEC-04-export-to-ci.md` · **Suggested plan file:** `specs/plans/spec-04-export-to-ci.md`
**Execution mode:** multi-agent, 3 implementers (chosen by the user)
**Modules touched:** server · client · shared-contracts · agent-runner (one test only) · repo root (`.gitignore`)
**Context read:**
- `CLAUDE.md` for the root, `server/`, `client/`, `agent-runner/` and `reviewer-core/`
- `INSIGHTS.md` for the root, `server/` and `client/`, plus `agent-runner/insights/INSIGHTS.md`
- `.claude/agents/implementer.md`
- `.claude/skills/pr-self-review/references/routing.md`
- the `SKILL.md` of `onion-architecture`, `frontend-ui-architecture`, `zod`, `drizzle-orm-patterns`, `postgresql-table-design` and `fastify-best-practices`

### Requirements
These are SPEC-04's own IDs, used as written. Nothing is renumbered or reworded.
- AC-1 to AC-82: `specs/SPEC-04-export-to-ci.md:89-252`
- NFR-1 to NFR-8: `specs/SPEC-04-export-to-ci.md:293-308`
- "Deferred to later iterations" (`:52-63`) and the Non-goals (`:33-50`) are hard out of scope.

### Decisions taken
- **Q1 (boot reaper) → accepted.** One-line exception to the Worktree B boundary: `reapStaleRunningRuns` gets `eq(source,'local')` (`server/src/modules/reviews/repository/run.repo.ts:105-111`). It gets a test and a note in the PR.
- **Q2 (Refresh run listing) → accepted.** For each installation:
  - list the newest page of workflow runs (100);
  - keep a run if its `updated_at` ≥ `last_synced_at`, if the installation has never synced, or if its (run id, attempt) is stored as `running`;
  - dedupe on (run id, attempt).
  More than 100 new runs between two refreshes is a known gap.
- **Q3 (skill snapshot) → accepted.** `ci_installations.exported_skills` is a server-only jsonb column of `[{skill_id, version}]`. `run_skills` rows are written only for `done` CI runs.
- **Q4 (YAML parser) → accepted.** Add `yaml` ^2 to `client/package.json`.
- **Q5 (zip route) → accepted.**
  - `POST /agents/:id/export-ci` handles `open_pr` only; `action:'files'` gets a 422.
  - `POST /agents/:id/export-ci/zip` takes the same body and returns `application/zip`.
- **REC1–REC8 → all accepted:**
  - REC1: `repo_id` FK with a unique index.
  - REC2: `CiErrorCode` enum.
  - REC3: a server-local verdict helper with a parity test; no reviewer-core edit.
  - REC4: AC-31–33 reuse the runner tests, plus one test for AC-33.
  - REC5: an in-process lock per repository.
  - REC6: a shared `CiRunsTable`.
  - REC7: a CI GitHub fake for tests.
  - REC8: a `RunnerBundle` port. Root `.gitignore` drops the `agent-runner/dist` negation.
- **OQ-1 → user default.** `agent-runner/dist/` stays gitignored. The server reads `agent-runner/dist/index.js` at export or preview time. If the file is missing, the server returns `ci_runner_unavailable` and the message "build the runner: cd agent-runner && npm run build".
- **Spec assumptions OQ-2 to OQ-15** are applied as the spec states them.

### Constraints
- **C1** Dependencies point inward. `routes.ts` calls one service method. Services take interfaces (no `Container`, no Drizzle, no adapters, no `process.env`). Only `repository.ts` imports `drizzle-orm` and `db/schema`. Source: `onion-architecture`.
- **C2** Validate requests with route zod schemas through `withTypeProvider<ZodTypeProvider>()`. Never hand-roll `parse`. Validation errors already return 422 (`server/src/app.ts:137-145`). Source: `server/CLAUDE.md` Conventions.
- **C3** Throw `AppError` subclasses; never build the error envelope by hand. Sources: `server/CLAUDE.md` Conventions, `server/src/platform/errors.ts:7-67`.
- **C4** Every new external system goes port → adapter → mock → lazy `Container` getter → `ContainerOverrides` field. The CI services are cached in `Container` (`??=`), so the export lock (C17) is shared across requests. Sources: `onion-architecture` ("New external system"), `server/src/platform/container.ts:62-128`.
- **C5** Read the GitHub token only through `SecretsProvider` and the `container.github()` path. The token never appears in bundle files, API responses, error messages or logs. Adapter error messages are built from `status` and the response's `message` only, never from the raw Octokit error. Sources: `server/CLAUDE.md` Conventions, NFR-1.
- **C6** Both `vendor/shared` copies stay byte-identical: edit `server/src/vendor/shared`, copy it to the client, and `diff -r` must be empty. Sources: root `CLAUDE.md` Gotchas, `client/CLAUDE.md` Gotchas.
- **C7** The migration is new and produced only with `cd server && pnpm db:generate`. Never edit existing migrations, and never run `db:migrate` or `dev.sh`. Source: `server/CLAUDE.md` Do not touch.
- **C8** Any test that imports `test/helpers/pg.ts` is named `*.it.test.ts`. Source: `server/CLAUDE.md` Gotchas.
- **C9** Client components get data only through `src/lib/hooks/*` → `src/lib/api.ts`. No `fetch` in components. Source: `client/CLAUDE.md` Conventions.
- **C10** Every user-visible string comes from `messages/en/{ci,agents,shell}.json`. Cost, duration and dates are formatted through the existing locale formatters. Sources: `client/CLAUDE.md` Conventions, NFR-8.
- **C11** `client/src/vendor/**` is off limits, with two exceptions: `vendor/ui/nav.ts` (the M2 exception) and the `vendor/shared` mirror (C6). Source: `client/CLAUDE.md` Do not touch.
- **C12** The client imports only types from `@devdigest/shared`. A runtime import breaks `next build`. Source: `client/INSIGHTS.md` → "`next build`: Module not found … for a runtime import from `@devdigest/shared`".
- **C13** A new agent-editor tab goes into both `TABS` (`AgentEditor/constants.ts`) and `VALID_TABS` (`client/src/app/agents/[id]/page.tsx:15`). Source: `client/INSIGHTS.md` → "A new agent editor tab must also be added to `VALID_TABS`".
- **C14** `@devdigest/ui` `Modal` is wrapped in `createPortal(…, document.body)` with a `typeof document` guard. Source: `client/INSIGHTS.md` → "`@devdigest/ui` Modal has no portal".
- **C15** `Textarea` and `Toggle` drop `aria-*` props. Label them with a `role="group"` wrapper. `Pencil` is not an `IconName` (use `Edit`). There is no `ChevronUp`. Sources: `client/INSIGHTS.md` → "`Textarea` and `Toggle` drop `aria-*` props", "`@devdigest/ui` gaps".
- **C16** `run_skills` rows exist only for `done` runs. Source: `server/INSIGHTS.md` → "`run_skills` rows exist only for `done` runs".
- **C17** The export lock is per repository and in-process (REC5). The unique index on `ci_installations.repo_id` is the DB backstop (REC1).
- **C18** No change to `agent-runner/src/**` source (spec Non-goals line 49) and no change to `reviewer-core/**` (REC3). The only `agent-runner` edit is one test.
- **C19** Worktree B boundary: no edits to the multi-run service, `modules/pulls/**` or the PR feed. The one exception is the Q1 line in `run.repo.ts`. Source: the brief.
- **C20** Each skill file's content is built with reviewer-core's `renderSkillBlock` (imported through the `@devdigest/reviewer-core` alias), the same format the studio run path uses. Do not create a third copy. Source: root `INSIGHTS.md` → "`renderSkillBlock` exists twice".
- **C21** After changing the client lockfile, check it with both pnpm 10 and the local pnpm. Source: `client/INSIGHTS.md` → "CI `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`".
- **C22** No relative imports across packages; use the `@devdigest/*` aliases. Source: root `CLAUDE.md` Gotchas.
- **C23** Zero LLM calls in preview, export and ingest. Source: NFR-4.
- **C24** GitHub responses and the result artifact are untrusted. The adapter validates response shapes with zod. Artifacts are size-capped before they are inflated (fflate `filter`), then `CiResultArtifact.safeParse`d and range-checked. Sources: spec "Untrusted inputs" (`:350-357`), `server/INSIGHTS.md` → "Zip import limits come from fflate's `filter`".
- **C25** Client tests follow the repo idiom: `fireEvent` plus `vi.mock` of `src/lib/hooks/*`, with no MSW or `user-event`. Tests that rerender use the `wrapper` option. Sources: `client/INSIGHTS.md` → "The `react-testing-library` skill assumes MSW…", "RTL `rerender(ui)` drops providers".
- **C26** Nothing from the "Deferred to later iterations" list. That means no:
  - auto-refresh or ETags;
  - installation states or "Config outdated";
  - CI Runs filters;
  - live secret check;
  - cost estimate;
  - public-repository notice;
  - model mapping;
  - tamper protection;
  - warnings about dropped workflow steps;
  - multiple agents per repository.

  Source: `specs/SPEC-04-export-to-ci.md:52-63`.

### Reuse
- `server/src/vendor/shared/contracts/eval-ci.ts:163-269`: the existing contracts `CiTarget`, `CiFile`, `AgentManifest`, `CiExportInput`, `CiInstallation`, `CiExport` and `CiResultArtifact`. Extend them; do not create parallel ones. `CiRun` stays deprecated and unused.
- `server/src/db/schema/ci.ts:4-12`: extend `ci_installations`. `ci_runs` is not touched.
- `server/src/db/schema/runs.ts:9-33`: `agent_runs` already has `source` `'local'|'ci'`, `findings_count`, `cost_usd`, `duration_ms`, `blockers` and `error`.
- `server/src/adapters/github/octokit.ts:246-350` (`openPullRequest`, `commitFiles`, `findOpenPr`): extend `commitFiles` with `resetToBase`.
- `server/src/modules/agents/repository.ts:295-316` `effectiveSkills()` returns `{id, name, description, body, version}`. It provides the bundle's skills and the version snapshot.
- `server/src/modules/skills/repository.ts:26` `STATS_SOURCES` already includes `'ci'`, so AC-71 needs only `run_skills` rows.
- `reviewer-core/src/output/to-review.ts:37` `gateTriggered`: the parity reference for the server verdict helper.
- `agent-runner/src/index.ts:31-33`: the env vars `DEVDIGEST_POST_AS` and `DEVDIGEST_RESULT_PATH` (default `devdigest-result.json`). `agent-runner/src/run.test.ts:247,262,277,289,319` already cover AC-31 and AC-32.
- `server/package.json:33,42`: `fflate` (zip and unzip) and `yaml` are already dependencies.
- `client/src/lib/hooks/core.ts:67` `useRepos()` (AC-3), `client/src/lib/hooks/agents.ts:15,61` `useAgent` and `useUpdateAgent` (AC-58, AC-60).
- `client/messages/en/ci.json` (`runs`, `exportWizard`, `ciTab`), `client/messages/en/shell.json` `nav.ci-runs`, `client/src/components/app-shell/helpers.ts:38` (the `/ci-runs` active key already exists).

### Hand-off contracts (fixed by this plan; WS2 and WS3 build against them in parallel)

**`CiErrorCode`** (new in `eval-ci.ts`) → thrown as `AppError` subclasses from `server/src/platform/errors.ts`:

| code | HTTP | thrown when | client AC |
|---|---|---|---|
| `ci_runner_unavailable` | 409 | `agent-runner/dist/index.js` is missing | AC-20 |
| `ci_provider_unsupported` | 422 | the agent's provider is not `openrouter` | AC-5 (server backstop) |
| `ci_repo_taken` | 409 | another agent is installed in the repository | AC-6, AC-7 |
| `ci_export_in_progress` | 409 | an export to the same repository is in flight | AC-48 |
| `github_token_missing` | 400 | no `GITHUB_TOKEN` (mapped from `container.github()`'s `ConfigError`) | AC-45 |
| `github_workflow_scope` | 403 | GitHub refuses to write `.github/workflows/*` | AC-44 |
| `github_actions_forbidden` | 403 | 403 on the Actions endpoints (per installation) | AC-74 |
| `github_unavailable` | 502 | 429, a rate-limit 403 (`x-ratelimit-remaining: 0`) or 5xx | AC-72 |
| `github_error` | 502 | any other GitHub error; `details: {status, message}` | AC-46, AC-57 |

A repository that is not in the workspace returns the existing `not_found` (404) (AC-4).

**Endpoints** (all in `server/src/modules/ci/routes.ts`; every one is workspace-scoped through `getContext`):

| Method + path | Body / query | Response |
|---|---|---|
| `POST /agents/:id/ci/preview` | `CiPreviewInput` | `CiPreview` |
| `POST /agents/:id/export-ci` | `CiExportInput` (`action` must be `open_pr`) | `CiExport` |
| `POST /agents/:id/export-ci/zip` | `CiExportInput` | `application/zip` with `content-disposition: attachment; filename="devdigest-ci.zip"` |
| `GET /agents/:id/ci?page=N` | `page` ≥ 1 (coerced) | `AgentCiOverview` (run history page size 20) |
| `GET /ci/runs?page=N` | `page` ≥ 1 | `CiRunListPage` (page size 50) |
| `POST /ci/refresh` | none | `CiRefreshResult` |

### Steps
| # | Module | Files (C create / M modify) | Change | Skills to apply | Review lenses | Constraints | Tests (add / update) | Covers |
|---|---|---|---|---|---|---|---|---|
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/eval-ci.ts` · M `server/src/vendor/shared/adapters.ts` · then copy both byte-for-byte to `client/src/vendor/shared/…` | Contract and port changes listed under "Contract changes" | zod | typescript-expert | C6, C12, C22 | C `server/test/ci-contracts.test.ts` | AC-8, AC-13, AC-22, AC-62–69 (port), AC-35, AC-38, Interfaces |
| 2 | server | M `server/src/db/schema/ci.ts` · M `server/src/db/schema/runs.ts` · C new migration via `pnpm db:generate` (+ `meta/*`) | Columns and indexes listed under "Migrations" | postgresql-table-design, drizzle-orm-patterns, onion-architecture | security | C7 | covered by the WS2 it-tests (they apply all migrations) | AC-40, AC-41, AC-63, AC-69, AC-71, NFR-5 |
| 3 | server | M `server/src/adapters/github/octokit.ts` · M `server/src/platform/errors.ts` · M `server/src/adapters/mocks.ts` · C `server/src/modules/ci/ports.ts` (only `RunnerBundle`) · C `server/src/adapters/runner-bundle/fs.ts` | New port methods and error mapping; `commitFiles({resetToBase})`; the CI error classes; stubs on `MockGitHubClient`; `MockRunnerBundle`; `FsRunnerBundle(path)` that returns `null` when the file is missing | onion-architecture, fastify-best-practices, security | typescript-expert | C3, C4, C5, C24 | C `server/test/github-ci-adapter.test.ts` (Octokit with an injected `fetch`) | AC-20 (server), AC-35, AC-38, AC-44–46, AC-65, AC-72, AC-74, NFR-1 |
| 4 | repo root | M `.gitignore` | Delete lines 3–6 (the comment and the `!agent-runner/dist/` lines). Add the comment `# agent-runner/dist is built locally (cd agent-runner && npm run build); the studio reads it at export time` | none (no routing row matches) | none | none | none | OQ-1 decision |
| 5 | server | C `server/src/modules/ci/{constants,types,workflow,bundle,verdict,artifact,zip}.ts` | Pure domain code: workflow generator, manifest and bundle builder, verdict, artifact parsing with NFR-3 limits, zip | onion-architecture, security, unit-testing | typescript-expert | C1, C18, C20, C23, C24, C26 | C `server/test/ci-workflow.test.ts` · C `server/test/ci-domain.test.ts` | AC-13, AC-16, AC-23–31, AC-40, AC-64, AC-66, NFR-3 |
| 6 | server | C `server/src/modules/ci/repository.ts` · M `server/src/modules/reviews/repository/run.repo.ts` (one line, Q1) | `CiRepository implements CiStore`. Q1 reaper filter `and(eq(status,'running'), eq(source,'local'))` | onion-architecture, drizzle-orm-patterns | security | C1, C16, C19 | in `ci-sync.it.test.ts` ("reaper skips CI runs") | AC-41, AC-42, AC-63, AC-67–71, NFR-5 |
| 7 | server | C `server/src/modules/ci/service.ts` (`CiExportService`) · C `server/src/modules/ci/sync-service.ts` (`CiSyncService`) | Use cases for preview, export, zip, overview, listRuns and refresh (flows below) | onion-architecture, security | typescript-expert | C1, C3, C5, C16, C17, C23 | in the step 8 it-tests | AC-4, AC-6, AC-16, AC-22, AC-35–42, AC-48, AC-49, AC-57, AC-62–71, NFR-1, NFR-4–6 |
| 8 | server | C `server/src/modules/ci/routes.ts` · M `server/src/modules/index.ts` · M `server/src/platform/container.ts` · M `server/src/platform/config.ts` · C `server/test/helpers/fake-github-ci.ts` · C `server/test/ci-export.it.test.ts` · C `server/test/ci-sync.it.test.ts` · M `agent-runner/src/run.test.ts` | Routes with the endpoint table; register module `ci`; getters `runnerBundle`, `ciExportService`, `ciSyncService` + `ContainerOverrides.runnerBundle`; `AppConfig.runnerBundlePath`; CI fake; one runner test | onion-architecture, fastify-best-practices, zod, security, unit-testing (runner test) | typescript-expert | C2, C4, C8, C18 | the files in this row | every server AC + AC-33, AC-60, NFR-1, NFR-2, NFR-4–6 |
| 9 | client | M `client/package.json` · M `client/pnpm-lock.yaml` · M `client/src/lib/api.ts` · C `client/src/lib/ci.ts` · C `client/src/lib/ci.test.ts` · C `client/src/lib/hooks/ci.ts` | Add `yaml`; `api.download(path, body): Promise<Blob>`; pure helpers; TanStack hooks | frontend-ui-architecture, react-best-practices, unit-testing | security | C9, C12, C21, C25 | C `client/src/lib/ci.test.ts` | AC-8, AC-9, AC-18, AC-49 (client), AC-62 (client) |
| 10 | client | C `client/src/components/ci/CiRunsTable/{CiRunsTable.tsx,CiRunsTable.test.tsx,helpers.ts,styles.ts}` · C `client/src/app/ci-runs/page.tsx` · C `client/src/app/ci-runs/_components/CiRunsView/{CiRunsView.tsx,CiRunsView.test.tsx,styles.ts}` · M `client/src/vendor/ui/nav.ts` · M `client/src/components/app-shell/Sidebar.test.tsx` | Shared runs table (REC6), CI Runs page, nav item `{ key: "ci-runs", label: "CI Runs", icon: <an existing IconName>, href: "/ci-runs" }` in "SKILLS LAB" after Eval | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C9–C11, C25 | the tests in this row | AC-72, AC-73, AC-75–79, AC-81, AC-82, NFR-7, NFR-8 |
| 11 | client | C `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/{CiTab.tsx,CiTab.test.tsx,InstallationRow.tsx,FailOnField.tsx,styles.ts,index.ts}` · C `…/CiTab/ExportCiWizard/{ExportCiWizard.tsx,ExportCiWizard.test.tsx,TargetStep.tsx,ConfigureStep.tsx,PreviewStep.tsx,InstallStep.tsx,helpers.ts,styles.ts}` · M `…/AgentEditor/{constants.ts,AgentEditor.tsx,AgentEditor.test.tsx}` · M `client/src/app/agents/[id]/page.tsx` (+ `page.test.tsx` if it lists tabs) · M `…/_components/ConfigTab/ConfigTab.tsx` · C `…/ConfigTab/ConfigTab.test.tsx` · M `client/messages/en/ci.json` · M `client/messages/en/agents.json` | CI tab and the 4-step wizard. Remove the gate from the Config tab (drop the `ci_fail_on` state and its PATCH field). i18n: replace `blockMergeDesc`, delete `publishDialog`, add the new keys | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C9, C10, C12–C15, C25, C26 | the tests in this row | AC-1–12, AC-14, AC-15, AC-17–21, AC-34, AC-43–47, AC-50–59, AC-61, AC-73, AC-74, AC-80, NFR-7, NFR-8 |
| 12 | integration | none (main session) · M `.claude/skills/pr-self-review/references/routing.md` | Run the Verification section. Add `agent-runner/src/**` to the `security` and `typescript-expert` globs. Add `agent-runner/CLAUDE.md` to "Module rules in every brief". Note that `unit-testing` still has no row | none | none | C6 | none | technical |

**Step 7 flows** (the implementer follows these; they add no behaviour):
- **Shared guards (preview, export, zip), in this order, all before any GitHub call:**
  1. The agent exists in the workspace, else `NotFoundError`.
  2. The repo is in the workspace (`repos` by `workspace_id` + `full_name`), else `NotFoundError` (AC-4).
  3. `agent.provider === 'openrouter'`, else `CiProviderUnsupportedError`.
  4. No installation for this `repo_id` belongs to another agent, else `CiRepoTakenError` (AC-6).
  5. `runnerBundle.read()` is not null, else `CiRunnerUnavailableError`.

  The 64 KB workflow check happens at the route schema (AC-22).
- **Bundle (pure, step 5):**
  - `.devdigest/agents/<slug>.yaml`: the slug is the installation's stored `manifest_path`, else `slugify(agent.name)` (AC-40). Content is `AgentManifest` YAML: name, provider, model, system_prompt, skill slugs, strategy, `ci_fail_on`.
  - `.devdigest/skills/<skill-slug>.md` per effective skill, with content `renderSkillBlock(skill)`.
  - `.devdigest/memory.jsonl` with `""`.
  - `.devdigest/runner/index.js` with the bundle text.
  - `.github/workflows/devdigest-review.yml`, the only file with `editable: true`.
  - The submitted `workflow` text replaces the generated workflow when present.
- **Export (`open_pr`):**
  1. Acquire the repo lock, else `CiExportInProgressError` (AC-48).
  2. Get the GitHub client, mapping `ConfigError` to `GitHubTokenMissingError`.
  3. Call `getDefaultBranch`.
  4. Call `findOpenPr(repo, 'devdigest/ci')`.
  5. Call `commitFiles({branch:'devdigest/ci', base: defaultBranch, resetToBase: open === null, message, files})`.
  6. If no PR was open, call `openPullRequest({title:'Add DevDigest CI review', head:'devdigest/ci', base: defaultBranch, body})`.
  7. Upsert the installation (pr_url, `ci_fail_on` = the agent's current value, triggers, post_as, manifest_path, exported_skills, installed_at = now).
  8. Release the lock in `finally`.
- **Zip:** run the same guards, build the files, call `zipSync`, then upsert the installation with `pr_url: null` (AC-42). No GitHub call.
- **Refresh (`CiSyncService.refresh(workspaceId)`):** for each installation of the workspace, follow Q2. For each kept run:
  - **Not completed:** upsert it as `running`.
  - **Completed:** `listRunArtifacts` → the artifact named `devdigest-result`.
    - If it is missing, expired, or the download returns `null`: `failed`, error `'result unavailable'`, findings and cost null (AC-65).
    - If `parseResultArtifact` returns invalid: `failed`, error `'invalid result'`, no artifact values kept (AC-66).
    - Otherwise `done`, with:
      - verdict = `ciVerdict(counts, installation.ci_fail_on)` (AC-64);
      - findings, cost and duration from the artifact;
      - `ran_at` = the run's `run_started_at ?? created_at`;
      - `run_skills` rows from `exported_skills` where the skill still exists (AC-71, C16).
  - A row already stored as `done` or `failed` for the same (run id, attempt) is left unchanged (AC-68).
  - On success, set `last_synced_at = now` and `last_error = null`. On a per-installation error, store `last_error {code, message}`, keep `last_synced_at`, and continue with the other installations (AC-57).
  - A missing token fails the whole call with `github_token_missing`.

### Skill rules per step
**Step 1 · zod**
- Use `z.enum` for every fixed set (`CiTrigger`, `CiPostAs`, `CiErrorCode`, `CiRunStatus2`).
- Export each schema together with its `z.infer` type, and its `z.input` type where a `.default()` exists (the file already follows this pattern).
- Use `.nullable()` for values the API returns as null and `.optional()` only for request fields.
- Put the 64 KB rule in the schema with a custom message: `workflow: z.string().refine(s => new TextEncoder().encode(s).length <= 65_536, { message: 'workflow exceeds 64 KB' }).optional()`.
- `triggers: z.array(CiTrigger).min(1).default(['opened','synchronize'])`.
- Contracts carry no DB or HTTP details: `exported_skills` and `repo_id` are not in the contract.

**Step 2 · postgresql-table-design**
- Index every new FK column by hand: `agent_runs.ci_installation_id`, `ci_installations.repo_id` (covered by its unique index).
- Use `TIMESTAMPTZ` for `last_synced_at`, `BIGINT` for the GitHub run id, `TEXT` for strings.
- Use `NOT NULL` with a `DEFAULT` where the value is always present (`triggers`, `post_as`, `exported_skills`).
- Give every FK an explicit `ON DELETE`.
- Make the (run id, attempt) uniqueness a partial unique index `WHERE source = 'ci'`.

**Step 2 · drizzle-orm-patterns**
- Write FK references as arrow functions (`() => repos.id`).
- Declare indexes in the table callback.
- Generate the migration with `generate`; never use `push`.

**Step 2 · onion-architecture**
- Schema files stay infrastructure.
- No new `*Row` type leaves `repository.ts`.

**Step 3 · onion-architecture**
- New port methods live in `vendor/shared/adapters.ts`.
- The Octokit implementation lives in `adapters/github/octokit.ts`.
- `MockGitHubClient` gets minimal stubs: empty arrays, `'main'`, `null`.
- `RunnerBundle { read(): Promise<string | null> }` lives in `modules/ci/ports.ts`; `FsRunnerBundle` lives in `adapters/runner-bundle/fs.ts`.
- Error classes go in `platform/errors.ts`.
- The adapter translates library errors into `AppError` subclasses.

**Step 3 · fastify-best-practices**
- Every error class extends `AppError` with a stable `code` and `statusCode`, so the global handler in `app.ts` formats the envelope (schema-first and encapsulation, Core Principles).

**Step 3 · security**
- Validate every Actions API response with a zod schema in the adapter.
- Build error messages from `err.status` and `err.response?.data?.message` only, never from request headers or the raw error (A09 logging, A02 misconfiguration).
- Do not follow artifact download redirects with the auth header on another host (Octokit's default `actions.downloadArtifact` is fine).
- Retries must not turn 4xx errors into retries: keep `withRetry`'s default predicate.

**Step 5 · onion-architecture**
- Pure files only: no `fs`, no `Date.now()` (the clock is passed in), no Drizzle, no Fastify.
- `fflate` and `yaml` are pure libraries and are allowed.

**Step 5 · security**
- `parseResultArtifact(zipBytes)` uses an `unzipSync` `filter`: at most 1 entry named `devdigest-result.json`, `originalSize` ≤ 1 MB, nothing is inflated past the cap.
- It then runs `JSON.parse` in `try`, then `CiResultArtifact.safeParse`.
- Range checks: counts 0–10 000, `cost_usd` 0–100, `duration_ms` 0–21 600 000. Anything else is `invalid`.
- The workflow uses only `actions/*`, the fork and draft guard, and least-privilege `permissions`.

**Step 5 · unit-testing**
- Use a fixed clock.
- Use no fakes in pure-function tests.
- Use no snapshots of the generated YAML: parse it with `yaml` and assert fields.
- Put an `// Expected:` comment before each assertion.

**Step 5 · the workflow shape (exact contract)**
- `on.pull_request.types` = the chosen triggers.
- `permissions: {contents: read, pull-requests: write, issues: write}`.
- `concurrency: {group: devdigest-review-${{ github.event.pull_request.number }}, cancel-in-progress: true}`.
- Job `review`:
  - `if: github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.draft == false`.
  - `runs-on: ubuntu-24.04`.
  - Steps:
    1. `actions/checkout@v4`.
    2. `actions/setup-node@v4` with `node-version: 22`.
    3. `run: node .devdigest/runner/index.js` with `env`:
       - `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}`
       - `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`
       - `PR_NUMBER: ${{ github.event.pull_request.number }}`
       - `DEVDIGEST_POST_AS: <mode>`
    4. `actions/upload-artifact@v4` with `if: always()` and `with: {name: devdigest-result, path: devdigest-result.json, if-no-files-found: ignore}`.

**Step 6 · onion-architecture**
- `CiStore` is declared in `modules/ci/types.ts`.
- The repository maps rows to contract DTOs: `pr_url` = `https://github.com/${repo}/pull/${n}`; `agent_name` comes from a left join, so a deleted agent gives null.
- Translate a unique violation on `ci_installations.repo_id` into `CiRepoTakenError`.

**Step 6 · drizzle-orm-patterns**
- Use `onConflictDoUpdate` on `repo_id` for the installation upsert.
- Use an upsert on the partial unique (run id, attempt) index, with a `where status = 'running'` guard so completed rows never change.
- Run the multi-step "store run + run_skills" in one `db.transaction`.
- Paginate with `.limit(size + 1).offset((page - 1) * size)` to compute `has_next`, ordered by `ran_at desc, id desc`.

**Step 7 · onion-architecture**
- Constructor deps are interfaces only: `CiStore`, `agents: {getById, effectiveSkills}`, `github: () => Promise<GitHubClient>`, `runnerBundle: RunnerBundle`, `now: () => Date`.
- No `Container`, no `process.env`.
- Throw only `AppError` subclasses.

**Step 7 · security**
- Check that the repository belongs to the workspace before any GitHub call (A01).
- Never put the token into files, DTOs or `last_error`.
- The studio ingests only counts; artifact strings such as `agent` are never stored.

**Step 8 · onion-architecture**
- Each route calls exactly one service method.
- `container.ts` is the only place that constructs `CiRepository`, `FsRunnerBundle` and the services.
- Services are cached with `??=`.

**Step 8 · fastify-best-practices**
- Declare `params`, `querystring`, `body` and `response` schemas for every JSON route.
- The zip route sets `reply.type('application/zip')` and `content-disposition`, returns a `Buffer`, and declares no response schema.
- Errors are thrown, never `reply.code` for domain errors.

**Step 8 · zod**
- `page: z.coerce.number().int().min(1).default(1)` (coercion for query data).
- `params: z.object({ id: z.string().uuid() })`.

**Step 8 · security**
- No route accepts inbound CI data (NFR-2): `/ci/refresh` takes no body.
- `local-only.ts` is untouched.

**Step 8 · unit-testing (runner test)**
- Inject `env` without `OPENROUTER_API_KEY`.
- The fake fetch records calls.
- Assert `exitCode === 1` and zero POSTs, each with an `// Expected:` comment.

**Step 9 · frontend-ui-architecture**
- Pure rules live in `src/lib/ci.ts`: `validateWorkflowYaml(text) → {ok} | {ok:false, line, message}` via `yaml` `parseDocument(...).errors[0].linePos[0].line`, `DEFAULT_TRIGGERS`, and `configKey(triggers, postAs)` for AC-19.
- The data layer is `hooks/ci.ts` only.
- Query keys go from generic to specific: `['ci','agent',id,page]`, `['ci','runs',page]`.
- `useRefreshCi` invalidates `['ci']` in the mutation definition.

**Step 9 · react-best-practices**
- Hooks are built on `useQuery` and `useMutation` and never copy server data into state.
- `useCiPreview` is a mutation: the wizard calls it on Continue from Configure.

**Step 9 · unit-testing**
- Plain tests of `validateWorkflowYaml` (an unclosed `[` gives its line number) and `configKey`, each with an `// Expected:` comment.

**Step 10 · frontend-ui-architecture**
- `CiRunsTable` takes data and callbacks through props: `{runs, showAgent, pageSize, page, hasNext, onPage, loading, error, onRetry}`. It has no domain hooks.
- The page file stays thin and renders `CiRunsView`, which calls the hooks.

**Step 10 · react-best-practices**
- Rows are keyed by run id.
- The "—" fallback and status text are derived in `helpers.ts`, not stored.

**Step 10 · next-best-practices**
- `page.tsx` is the route file; the interactive view is a `'use client'` leaf.
- No `fetch` in an RSC.

**Step 10 · react-testing-library**
- Query by role and text.
- Mock hooks with `vi.mock('@/lib/hooks/ci')`.
- Use `fireEvent`.
- Wrap in `NextIntlClientProvider` with the `ci` and `shell` messages through `wrapper`.

**Step 11 · frontend-ui-architecture**
- The wizard lives inside `CiTab/`, which is its only consumer.
- Step components render; validity rules come from `src/lib/ci.ts` and `ExportCiWizard/helpers.ts`.
- Wizard state is lifted only to `ExportCiWizard`.

**Step 11 · react-best-practices**
- AC-19: compare the current `configKey` with the stored `generatedFor` key instead of syncing it in an effect.
- AC-50: the opener's ref is passed in, and focus returns to it in the close handler, not in an effect chain.

**Step 11 · next-best-practices**
- Client components only.
- `?tab=ci` is read through the existing `page.tsx` URL state.

**Step 11 · react-testing-library**
- Pending states use a never-resolving mocked mutation or query (AC-14, AC-47, AC-81).
- Keyboard tests (NFR-7, AC-50) use `fireEvent.keyDown(…, {key:'Escape'})` and `focus()` assertions.

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS1 | implementer | 1–4 | both `vendor/shared/contracts/eval-ci.ts` and `vendor/shared/adapters.ts` copies · `server/src/db/schema/{ci,runs}.ts` · new migration + `meta/*` · `server/src/adapters/github/octokit.ts` · `server/src/adapters/mocks.ts` · `server/src/adapters/runner-bundle/fs.ts` · `server/src/platform/errors.ts` · `server/src/modules/ci/ports.ts` · `server/test/ci-contracts.test.ts` · `server/test/github-ci-adapter.test.ts` · `.gitignore` | none | 1 |
| WS2 | implementer | 5–8 | `server/src/modules/ci/**` except `ports.ts` · `server/src/modules/index.ts` · `server/src/platform/{container,config}.ts` · `server/src/modules/reviews/repository/run.repo.ts` (one line) · `server/test/helpers/fake-github-ci.ts` · `server/test/ci-{workflow,domain}.test.ts` · `server/test/ci-{export,sync}.it.test.ts` · `agent-runner/src/run.test.ts` | WS1 | 2 |
| WS3 | implementer | 9–11 | `client/package.json` · `client/pnpm-lock.yaml` · `client/src/lib/{api,ci,ci.test}.ts` · `client/src/lib/hooks/ci.ts` · `client/src/components/ci/**` · `client/src/app/ci-runs/**` · `client/src/vendor/ui/nav.ts` · `client/src/components/app-shell/Sidebar.test.tsx` · `client/src/app/agents/[id]/page.tsx` (+ `page.test.tsx`) · `…/AgentEditor/{constants.ts,AgentEditor.tsx,AgentEditor.test.tsx}` · `…/AgentEditor/_components/CiTab/**` · `…/AgentEditor/_components/ConfigTab/**` · `client/messages/en/{ci,agents}.json` | WS1 | 2 |
| Integration | main session | 12 | `.claude/skills/pr-self-review/references/routing.md` | WS2, WS3 | last |

WS2 and WS3 can share wave 2 because WS3 compiles against `client/src/vendor/shared`, which is finished in WS1, and the two streams share no package and no alias link.

#### Stream briefs (paste into `implementer`)

**WS1 brief**
> Stream mode · Plan `specs/plans/spec-04-export-to-ci.md` · **WS1** (steps 1–4).
>
> **Steps.** Run steps 1–4 only.
>
> **Files you own.** Only the files in the WS1 row of the Execution table.
>
> **Files owned by other streams; never edit them:**
> - `server/src/modules/ci/**` except `ports.ts`
> - `server/src/modules/index.ts`
> - `server/src/platform/{container,config}.ts`
> - `server/src/modules/reviews/**`
> - `server/test/ci-*.ts` except `ci-contracts.test.ts`
> - `server/test/helpers/fake-github-ci.ts`
> - `agent-runner/**`
> - everything under `client/` except `client/src/vendor/shared/**`
>
> **Order of work:**
> 1. Contracts and port in `server/src/vendor/shared`, then copy both files byte-for-byte to `client/src/vendor/shared`. `diff -r server/src/vendor/shared client/src/vendor/shared` must be empty.
> 2. Schema, then `cd server && pnpm db:generate`. Never run `db:migrate` or `dev.sh`. Paste the generated SQL into your report.
> 3. Adapter, errors, mock, runner-bundle port and adapter.
> 4. `.gitignore`.
>
> **Checks:**
> - `cd server && pnpm typecheck && pnpm exec vitest run ci-contracts github-ci-adapter adapters`
> - `cd client && pnpm typecheck`
>
> **Hand-off.** Do not change the hand-off tables (endpoints, `CiErrorCode`). They are the contract the WS2 and WS3 streams build against.

**WS2 brief**
> Stream mode · Plan `specs/plans/spec-04-export-to-ci.md` · **WS2** (steps 5–8). WS1 is done.
>
> **Files you own.** Only the files in the WS2 row of the Execution table.
>
> **Files owned by other streams:**
> - all WS1 files (contracts, schema, migration, `octokit.ts`, `mocks.ts`, `errors.ts`, `modules/ci/ports.ts`, `adapters/runner-bundle/fs.ts`)
> - everything under `client/` (WS3)
>
> If a WS1 file needs a change, stop and report it; do not edit it.
>
> **Boundary:**
> - Do not touch `modules/pulls/**`, the multi-run service or the PR feed.
> - The only edit outside `modules/ci` is the one-line reaper filter in `reviews/repository/run.repo.ts` (decision Q1), with its test.
> - `agent-runner/` gets only the one new test in `src/run.test.ts`; its source does not change.
> - `reviewer-core/` does not change.
>
> **Implementation.** Implement the step 7 flows exactly. Build the endpoints from the hand-off table.
>
> **Checks:**
> - `cd server && pnpm typecheck && pnpm exec vitest run ci- --exclude '**/*.it.test.ts'`
> - `cd server && pnpm exec vitest run ci-export.it ci-sync.it` (Docker; testcontainers applies migrations to a throwaway DB, which is allowed)
> - `cd agent-runner && npm run typecheck && npm test` (run `cd reviewer-core && npm ci` first if `zod` or `openai` cannot be resolved)

**WS3 brief**
> Stream mode · Plan `specs/plans/spec-04-export-to-ci.md` · **WS3** (steps 9–11). WS1 is done. WS2 may still be running; you build against the hand-off endpoint table and the `client/src/vendor/shared` contracts, with hooks mocked in tests.
>
> **Files you own.** Only the files in the WS3 row of the Execution table.
>
> **Files owned by other streams:**
> - everything under `server/`, `agent-runner/` and `.gitignore`
> - `client/src/vendor/shared/**` (WS1; read it, never edit it)
>
> **Dependency.** Add the dependency with `cd client && pnpm add yaml@^2`. Then check the lockfile with:
> - `npx pnpm@10 install --frozen-lockfile --lockfile-only`
> - `pnpm install --frozen-lockfile`
>
> **Imports.** Import only types from `@devdigest/shared`.
>
> **Design.** Use `specs/designs/export-to-ci/01–05` for layout only. The spec wins where they differ:
> - no Stats tab and no extra nav items;
> - no secret status;
> - the file count comes from the API;
> - none of the Deferred items.
>
> **Checks:**
> - `cd client && pnpm typecheck && pnpm exec vitest run ci CiRuns CiTab ExportCiWizard ConfigTab AgentEditor Sidebar`
> - Filter by name, not by path: paths with brackets match nothing (`client/INSIGHTS.md`).

### Contract changes
All of these go in both copies of `vendor/shared/contracts/eval-ci.ts` unless stated.
- **New** `CiTrigger = z.enum(['opened','synchronize','reopened'])` and `CiPostAs = z.enum(['github_review','pr_comment','none'])`.
- **New** `CiErrorCode`, as listed in the hand-off table.
- **Changed** `CiExportInput`:
  - `post_as: CiPostAs.default('github_review')`
  - `triggers: z.array(CiTrigger).min(1).default(['opened','synchronize'])`
  - `base: z.string().optional()` (ignored; the server uses the repository's default branch)
  - add `workflow` (≤ 64 KB, refine)
  - **Consumers:** the new routes and client hooks only; nothing imports it today.
- **New** `CiPreviewInput = CiExportInput.pick({ repo: true, triggers: true, post_as: true })` and `CiPreview = z.object({ files: z.array(CiFile) })`.
- **Changed** `CiInstallation`. It adds:
  - `pr_url: string|null`
  - `ci_fail_on: CiFailOn`
  - `triggers: CiTrigger[]`
  - `post_as: CiPostAs`
  - `last_synced_at: string|null`
  - `last_error: {code: string, message: string}|null`

  **Consumers:** `CiExport` and the new overview.
- **New** `CiRunListItem`:
  - `id`, `ran_at`, `repo`, `pr_number: int|null`, `pr_url: string|null`
  - `agent_id: string|null`, `agent_name: string|null`
  - `verdict: Verdict|null` (only `request_changes` or `comment`)
  - `findings_count: int|null`, `cost_usd: number|null`, `duration_ms: int|null`
  - `status: z.enum(['running','done','failed'])`, `error: string|null`
  - `actions_url: string`, `github_run_id: number`, `run_attempt: int`
- **New** `CiRunListPage = { items: CiRunListItem[], page, page_size, has_next, last_synced_at: string|null }`.
- **New** `AgentCiOverview = { installations: (CiInstallation & { latest_run: CiRunListItem|null })[], taken_repos: { repo, agent_name }[], runs: CiRunListPage }`. `taken_repos` lists the repositories other agents in the workspace are installed in (AC-7).
- **New** `CiRefreshResult = { installations: { id, repo, last_synced_at: string|null, last_error: {code,message}|null }[] }`.
- **Unchanged:** `CiResultArtifact` and `AgentManifest`. `CiRun` stays unchanged and deprecated.
- **Port change** in `vendor/shared/adapters.ts` (both copies):
  - `CommitFilesPayload.resetToBase?: boolean`
  - new types `WorkflowRunMeta {id, run_attempt, status, conclusion|null, html_url, created_at, updated_at, run_started_at|null, pr_number|null}` and `RunArtifactMeta {id, name, expired, size_in_bytes}`
  - new `GitHubClient` methods:
    - `getDefaultBranch(repo): Promise<string>`
    - `listWorkflowRuns(repo, workflowFile, opts: {perPage: number}): Promise<WorkflowRunMeta[]>`
    - `listRunArtifacts(repo, runId): Promise<RunArtifactMeta[]>`
    - `downloadArtifact(repo, artifactId): Promise<Uint8Array | null>` (`null` on 404/410)

  **Consumers:** `octokit.ts` and `mocks.ts`, the only implementers.

### Migrations
- **Needed: yes.** One new file, generated in step 2 with `pnpm db:generate`. **Generate only. Applying it needs the user's approval.**
- **Expected SQL for `ci_installations`:**
  - `ADD repo_id uuid NOT NULL REFERENCES repos(id) ON DELETE CASCADE` plus `UNIQUE INDEX ci_installations_repo_uq (repo_id)`. NOT NULL is safe because no code has ever written to this table; if `drizzle-kit` warns, report it.
  - `ADD pr_url text`
  - `ADD ci_fail_on text NOT NULL DEFAULT 'critical'`
  - `ADD triggers jsonb NOT NULL DEFAULT '["opened","synchronize"]'`
  - `ADD post_as text NOT NULL DEFAULT 'github_review'`
  - `ADD manifest_path text NOT NULL DEFAULT ''`
  - `ADD exported_skills jsonb NOT NULL DEFAULT '[]'`
  - `ADD last_synced_at timestamptz`
  - `ADD last_error jsonb`
  - `INDEX (agent_id)`
- **Expected SQL for `agent_runs`:**
  - `ADD repo text`, `ADD pr_number integer`, `ADD github_run_id bigint`, `ADD github_run_attempt integer`, `ADD actions_url text`, `ADD verdict text`
  - `ADD ci_installation_id uuid REFERENCES ci_installations(id) ON DELETE SET NULL` plus `INDEX (ci_installation_id)`
  - `UNIQUE INDEX agent_runs_ci_run_uq (github_run_id, github_run_attempt) WHERE source = 'ci'`
  - `pr_id` stays null for CI rows.

### Verification (run in this order, Integration step)
1. `diff -r server/src/vendor/shared client/src/vendor/shared` must print nothing. Proves C6.
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`. Proves the server types and unit tests (workflow, domain, contracts, adapter).
3. `cd server && pnpm exec vitest run .it.test` (Docker). Proves export, sync, reaper, AC-60, AC-70, NFR-1/4/5/6, and no regressions in the existing it-suites.
4. `cd agent-runner && npm run typecheck && npm test`. Proves AC-31–33 and that the contract changes did not break the runner (it aliases `server/src/vendor/shared`).
5. `cd client && pnpm typecheck && pnpm test`. Proves the client ACs.
6. `cd client && pnpm build`. The first new runtime dependency (`yaml`) and the C12 type-only rule are checked only by `next build`.
7. `cd client && npx pnpm@10 install --frozen-lockfile --lockfile-only`. Proves C21.
8. `grep -lE "drizzle-orm|db/schema|db/client|from 'fastify'" server/src/modules/ci/{service,sync-service,workflow,bundle,verdict,artifact,zip,constants,types}.ts` must print nothing. Proves C1.
9. `git diff --stat -- reviewer-core agent-runner/src ':!agent-runner/src/run.test.ts' server/src/modules/pulls` must print nothing. Proves C18 and C19.

`./scripts/e2e.sh` is not run: the spec plans no e2e flow (all ACs are verified by unit and integration tests).

### Traceability (AC/NFR → step → test)
| Requirement | Step | Test (file › case) |
|---|---|---|
| AC-1, AC-2 | 11 | `ExportCiWizard.test.tsx` › "renders Target·Configure·Preview·Install with Target active" · "only GitHub Actions selectable; others Coming soon" |
| AC-3 | 11 | `ExportCiWizard.test.tsx` › "repo picker lists workspace repos, no free text" |
| AC-4 | 7, 8 | `ci-export.it.test.ts` › "repo outside workspace → 404, zero GitHub calls" (preview + export + zip) |
| AC-5 | 11, 7 | `ExportCiWizard.test.tsx` › "openai agent: Continue disabled + message"; `ci-export.it` › "non-openrouter → ci_provider_unsupported" |
| AC-6 | 7, 8 | `ci-export.it` › "agent B on A's repo → 409 ci_repo_taken, zero calls" |
| AC-7 | 11 | `ExportCiWizard.test.tsx` › "taken repo shows message, Continue disabled" |
| AC-8, AC-9 | 9, 11 | `ci.test.ts` › DEFAULT_TRIGGERS; `ExportCiWizard.test.tsx` › "two chips checked, reopened unchecked" · "no trigger → Select at least one trigger" |
| AC-10, AC-11, AC-12 | 11 | `ExportCiWizard.test.tsx` › "three post modes, GitHub review recommended" · "static secrets checklist, no status" · "merge hint without GitHub App claim" |
| AC-13 | 5 | `ci-workflow.test.ts` › "opened+reopened & pr_comment → exact types, DEVDIGEST_POST_AS=pr_comment" |
| AC-14, AC-15 | 11 | `ExportCiWizard.test.tsx` › "pending preview: loading, Continue disabled" · "lists API paths, workflow selected" |
| AC-16 | 5, 8 | `ci-domain.test.ts` › "bundle paths"; `ci-export.it` › "preview with 2 enabled skills → 6 files, memory empty" |
| AC-17, AC-18, AC-19 | 9, 11 | `ExportCiWizard.test.tsx` › "only workflow editable" · "unclosed bracket → line N, Continue disabled" · "edited + changed trigger → confirm; cancel keeps text"; `ci.test.ts` › validateWorkflowYaml |
| AC-20, AC-21 | 3, 11 | `github-ci-adapter.test.ts` › "FsRunnerBundle missing → null"; `ci-export.it` › "no runner → 409 ci_runner_unavailable"; `ExportCiWizard.test.tsx` › "runner not built message" · "500 → error + Retry re-sends" |
| AC-22 | 1, 8 | `ci-contracts.test.ts` › "workflow > 64 KB rejected"; `ci-export.it` › "65 KB → 422, zero calls" |
| AC-23 to AC-30 | 5 | `ci-workflow.test.ts` › one case per AC (node step, `uses` all `actions/`, only two secrets, exact permissions, fork guard, draft guard, concurrency, ubuntu-24.04 + node 22, upload `if: always()`) |
| AC-31, AC-32 | (existing) | `agent-runner/src/run.test.ts` › "AC-23: verdict … deterministic gate" · "post_as github_review / pr_comment / none" |
| AC-33 | 8 | `agent-runner/src/run.test.ts` › "missing OPENROUTER_API_KEY → exit 1, no POST" |
| AC-34 | 11 | `ExportCiWizard.test.tsx` › "both cards, PR preselected, '6 generated files'" |
| AC-35 to AC-39 | 3, 7, 8 | `ci-export.it` › "one commit on devdigest/ci from non-main default" · "opens PR with title/head/base" · "existing open PR → no new PR, its URL" · "stale branch + closed PR → resetToBase" · "no write to default branch across suite" |
| AC-40, AC-41, AC-42 | 6, 7, 8 | `ci-export.it` › "rename + re-export keeps first manifest path" · "two exports → one installation, second values" · "zip → installation with null pr_url" |
| AC-43 to AC-47 | 11 | `ExportCiWizard.test.tsx` › "success: PR link + 3 checklist items" · "github_workflow_scope message + Retry + zip" · "github_token_missing → Settings link" · "403 status+message+Retry" · "pending install → 'Installing…' disabled" |
| AC-48 | 7, 8 | `ci-export.it` › "two concurrent exports → one 200, one 409, one commit" |
| AC-49 | 8, 9, 11 | `ci-export.it` › "zip entries equal preview paths and contents"; `ExportCiWizard.test.tsx` › "zip option calls download" |
| AC-50 | 11 | `CiTab.test.tsx` › "Escape closes wizard, focus returns to Add to CI" |
| AC-51 to AC-56 | 11 | `CiTab.test.tsx` › "two rows with all values; 'No runs yet'" · "Active in 2 repos" · "Update CI config prefills" · "Add repository opens empty Target" · "empty state + button" · "fork note" |
| AC-57 | 7, 8, 11 | `ci-sync.it` › "one repo 404 → its row errored, other synced"; `CiTab.test.tsx` › "row shows its error" |
| AC-58, AC-59, AC-61 | 11 | `CiTab.test.tsx` › "Fail CI on 4 options, current selected" · "notice after save with installation"; `ConfigTab.test.tsx` › "no CI gate field" |
| AC-60 | 8 | `ci-export.it` › "PATCH ci_fail_on saves, zero GitHub calls" |
| AC-62 to AC-71 | 6, 7, 8 | `ci-sync.it` › "3 new runs → 3 CI runs" · "stored values via API, source ci" · (`ci-domain.test.ts` › verdict + parity with `gateTriggered`) · "no artifact / 410 → result unavailable" · "findings_count -1 → invalid result, empty values" · "running → done on next refresh" · "repeat refresh unchanged" · "run 7 attempts 1,2 → 2 runs" · "PR #5 history and PR-list cost unchanged" · "skill S stats +1" · "reaper skips CI running runs" |
| AC-72, AC-73 | 10, 11 | `CiRunsView.test.tsx` › "refresh error + Last synced above kept rows" · "Refresh + Last synced"; `CiTab.test.tsx` › "Refresh + Last synced" |
| AC-74 | 3, 11 | `github-ci-adapter.test.ts` › "403 on runs → github_actions_forbidden"; `CiTab.test.tsx` › "Actions: read message on row" |
| AC-75 | 10 | `Sidebar.test.tsx` › "CI Runs links /ci-runs, active there" |
| AC-76 to AC-82 | 10, 11 | `CiRunsTable.test.tsx` › "51 runs → 50 rows desc, 10 values, links, next page" · "null cost/duration → —" · "Deleted agent" · "skeleton while loading" · "500 → error + Retry"; `CiRunsView.test.tsx` › "No CI runs yet + Agents link"; `CiTab.test.tsx` › "history 9 columns, 20 per page" |
| NFR-1 | 3, 8 | `ci-export.it` › "fake secret value absent from files, responses, `app.log` spy calls, last_error" |
| NFR-2 | 8 | inspection: `routes.ts` has no ingest route; `git diff -- server/src/platform/local-only.ts` is empty |
| NFR-3 | 5, 8 | `ci-domain.test.ts` › "limits accepted at bound, rejected one step past" (counts, cost, duration, 1 MB); `ci-sync.it` › "oversize artifact → invalid result" |
| NFR-4 | 8 | `ci-export.it` + `ci-sync.it` › "MockLLMProvider.calls is empty" |
| NFR-5 | 6, 8 | `ci-sync.it` › "10 refreshes over 5 runs → 5 runs" |
| NFR-6 | 7, 8 | `ci-export.it` › "fake fails at each call in turn → no ref moved before commit, never a second PR" |
| NFR-7 | 10, 11 | `CiRunsTable.test.tsx` › "status/verdict badges have text"; `ExportCiWizard.test.tsx` › "controls reachable via Tab/Enter" |
| NFR-8 | 10, 11 | inspection (architecture-reviewer): no hard-coded strings; formatters from `src/lib/format.ts` |
| technical | 12 | Verification 1, 6, 7, 8, 9 |

### Acceptance criteria (definition of done)
- **AC-T1** Every row of the traceability table has its named test, and that test passes. Proves: every R# above. Checked by: Verification 2–5.
- **AC-T2** The two `vendor/shared` copies are identical. Proves: technical (C6). Checked by: Verification 1.
- **AC-T3** Exactly one new migration exists and no existing migration changed. Proves: technical (C7). Checked by: `git status server/src/db/migrations` shows only additions.
- **AC-T4** `next build` succeeds. Proves: technical (C12, Q4). Checked by: Verification 6.
- **AC-T5** No changes in `reviewer-core/`, in `agent-runner/src` other than `run.test.ts`, or in `modules/pulls`. Proves: technical (C18, C19). Checked by: Verification 9.
- **AC-T6** The new application and domain files import no outer-ring modules. Proves: technical (C1). Checked by: Verification 8.

### Post-implementation (in this order)
1. **architecture-reviewer** (fresh context; the main session spawns it after Integration is green):
   > Review the SPEC-04 change for layering only. Changed files: `git diff --name-only main...HEAD` plus untracked files under `server/src/modules/ci/`, `server/src/adapters/runner-bundle/`, `client/src/components/ci/`, `client/src/app/ci-runs/` and `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/`.
   >
   > Lenses:
   > - `onion-architecture` (server; check C1 to C4 of `specs/plans/spec-04-export-to-ci.md`)
   > - `frontend-ui-architecture` (client; check C9 to C12)
   > - the mirror rule (C6)
   >
   > Also check:
   > - no new duplicate of `renderSkillBlock` or of the gate rank map beyond `modules/ci/verdict.ts`, which has a parity test;
   > - `CiRunsTable` takes no domain hooks;
   > - only `container.ts` constructs `CiRepository` and `FsRunnerBundle`.
   >
   > Report findings with `path:line` and severity. Do not edit files.
2. **test-writer** (optional; only if plan-verifier's dry run or the architecture review lists untested rows):
   > Add tests only for these gap rows: `<IDs from the review>`. Likely candidates are NFR-1 (log spy), the NFR-3 boundary values and the NFR-7 keyboard checks. Follow `TESTING.md`. Server tests that use `test/helpers/pg.ts` are named `*.it.test.ts`. Client tests use the repo idiom (C25). Do not change production code; report any code bug you find instead.
3. **plan-verifier** (last):
   > Verify `specs/plans/spec-04-export-to-ci.md` against the working tree. For every row of the Traceability table, confirm the named test exists and passes, citing `path:line`. Confirm AC-T1 to AC-T6. Confirm that no step added behaviour beyond SPEC-04 and the Deferred list (C26). Run the Verification section in order and report PASS or FAIL per AC with evidence.
4. **Main session.** Update `routing.md` (step 12), then fix any gaps through `implementer` in Fix mode.
5. **User.** Approve and apply the migration (`cd server && pnpm db:migrate`). Build the runner (`cd agent-runner && npm ci && npm run build`). Run `/pr-self-review`. The PR description notes the Q1 one-line exception in `reviews/repository/run.repo.ts`.

### Out of scope (other agents or the user)
- Spec changes (status, AC edits, closing OQ-1 and OQ-16 in the spec): the user or the caller.
- Architecture review and security review: separate agents.
- `/pr-self-review`, commit, push, applying the migration, building `agent-runner/dist`: the user.
- Everything in the spec's Deferred list and Non-goals, including the CI Runs filters, auto-refresh, the `ci_runs`/`CiRun` removal and MCP tools.
- e2e flows.

### Risks / open questions
- **Bundle size.** The runner bundle is probably 1–3 MB. It travels in every preview response and in `createTree` content. If GitHub rejects inline tree content of that size, switch to `createBlob` per file inside `octokit.ts` (WS1 owns it; it is a fix-mode item, not a scope change).
- **Workflow-scope error detection.** It relies on GitHub's message text: "refusing to allow … workflow" with status 403, 404 or 422. Pin it in `github-ci-adapter.test.ts`. An unmatched variant falls back to `github_error` (AC-46), which is still usable.
- **Default-branch resolution.** `getDefaultBranch` reads from GitHub; `repos.default_branch` may be stale and is not used.
- **NFR-1 log assertion.** `buildApp` has no log-stream option (`server/src/app.ts:42-54`). The test spies on `app.log` methods. If that proves impossible with `logLevel: 'silent'`, report it as a gap rather than adding an `app.ts` option.
- **`/ci-runs` and typecheck.** `client/CLAUDE.md` Gotchas: a stale `.next` can fail `pnpm typecheck` for the new `/ci-runs` route until `next dev` or `build` regenerates it. Verification 6 regenerates it.
- **Refresh page cap.** Refresh lists at most 100 runs per installation (Q2). More than that between two refreshes is accepted.
- **OQ-10** (the export PR triggers the workflow before the secret is set) is mitigated only by the AC-43 checklist.

### Candidate insights (for the caller to record via engineering-insights)
- The boot reaper `reapStaleRunningRuns` matches every `agent_runs` row with status `running`, regardless of source. Any non-local run source must be excluded there, or it turns `failed` after a restart. Target: `server/INSIGHTS.md` (Codebase Patterns), after the Q1 fix is verified.
- GitHub keeps a run's original `created_at` when it is re-run, so a `created>=` filter misses new attempts. Use `updated_at` together with (id, attempt) dedupe. Target: root `INSIGHTS.md` (Tool & Library Notes), only once it is verified against the real API (otherwise Open Questions).


## Amendment 1 — several agents per repository
Spec delta: D26 (replaces D6), D27, D28 · AC-6 withdrawn · AC-7, 28, 35–38, 40, 62, NFR-6 changed · AC-83–88 added · EC-37–42. AC-16/AC-39 text unchanged, but their tests encode the old paths/branch.
Execution mode: single-agent (≈20 files in 3 packages with a strict contracts → server → client order; the server-side split would share alias-linked packages).

Notes:
- Wizard data already exists: `AgentCiOverview.installations` (this agent's repos) and `taken_repos` (other agents' repos and names), `server/src/modules/ci/repository.ts:247-290`. No new endpoint.
- The runner already reads `DEVDIGEST_DIR` (`agent-runner/src/index.ts:31`) and loads `<dir>/agents/*.yaml` and `<dir>/skills/<slug>.md`. No runner change.

### Decisions
- Layout per agent: `.devdigest/<slug>/agents/<slug>.yaml`, `.devdigest/<slug>/skills/<skill-slug>.md`, `.devdigest/<slug>/memory.jsonl`, `.github/workflows/devdigest-<slug>.yml` with `DEVDIGEST_DIR: .devdigest/<slug>`. One shared runner `.devdigest/runner/index.js`.
- Branch and PR per agent: `devdigest/ci-<slug>`. PR title stays "Add DevDigest CI review" (AC-36).
- Slug fixed at first export and stored on the installation; `-2/-3` on collision; never `runner` (AC-88).
- Re-export deletes stale paths only inside `.devdigest/<slug>/` (replaces the CR-1/CR-10 cleanup of `.devdigest/agents/`); "list on the tree the commit is built from" stays.
- No legacy single-agent layout handling. `CiRepoTakenError` and code `ci_repo_taken` removed.
- Planner choice: keep column `manifest_path` (written with the per-agent manifest path) so `drizzle-kit generate` does not stop on a rename prompt; reads use `slug`.
- Planner choice: keep field name `taken_repos` on `AgentCiOverview`; only its doc comment changes (AC-83).
- Planner choice: export lock stays per repository, in-process (C17); it also makes slug allocation safe in one process.

### Steps
| # | Module | Files (create / modify) | Change | Skills to apply | Review lenses | Constraints | Tests (add / update) | Covers |
|---|---|---|---|---|---|---|---|---|
| A1.1 | shared-contracts | M `server/src/vendor/shared/contracts/eval-ci.ts` · M `server/src/vendor/shared/adapters.ts` (comment) · copy both to `client/src/vendor/shared/…` · M `client/src/test/ci-fixtures.tsx` | `CiInstallation` + `slug: z.string()`; `CiErrorCode` − `'ci_repo_taken'`; `taken_repos` comment → "other agents installed per repository (AC-83)"; manifest-path comment → `.devdigest/<agent-slug>/agents/<agent-slug>.yaml`; `CommitFilesPayload.branch` example → `devdigest/ci-<slug>`; `makeInstallation` + `slug: "security-reviewer"` | zod, react-testing-library | typescript-expert, frontend-ui-architecture | C6, C12, C22 | U `server/test/ci-contracts.test.ts`: `slug` in `base`; 8 error codes without `ci_repo_taken`; missing `slug` rejected | AC-6, AC-40, Interfaces |
| A1.2 | server (db) | M `server/src/db/schema/ci.ts` · C `server/src/db/migrations/0017_*.sql` + `meta/0017_snapshot.json` + M `meta/_journal.json` (generated) | Add `slug: text('slug').notNull()`; replace `ci_installations_repo_uq` with `ci_installations_agent_repo_uq (agent_id, repo_id)` and `ci_installations_repo_slug_uq (repo_id, slug)`; keep `agentIdx`, `manifestPath`; `cd server && pnpm db:generate` | drizzle-orm-patterns, postgresql-table-design, onion-architecture | security | C7, C27, C30 | none (A1.4 it-tests) | D26(4), AC-88 |
| A1.3 | server (domain) | M `server/src/modules/ci/constants.ts` · M `bundle.ts` · M `workflow.ts` | constants: remove `CI_BRANCH`, `MANIFEST_DIR`, `WORKFLOW_FILE`, `WORKFLOW_PATH`, `MEMORY_PATH`; add `CI_BRANCH_PREFIX = 'devdigest/ci-'`, `RESERVED_SLUGS = ['runner']`. bundle: pure `agentPaths(slug)` → `{ dir, manifest, skillsDir, memory, workflowFile, workflowPath, branch }`; pure `allocateSlug(name, taken)` (slugify, then `-2`, `-3` while in `taken ∪ RESERVED_SLUGS`); `BundleInput` takes `slug`. workflow: `WorkflowInput` + `slug`, `agentName`; concurrency group `devdigest-${slug}-${{ github.event.pull_request.number }}`; `jobs.review.name: DevDigest: ${agentName}`; runner step env `DEVDIGEST_DIR: .devdigest/${slug}` | onion-architecture | security | C1, C27, C28, C29 | U `ci-domain.test.ts`: AC-16 per-agent paths; AC-17 editable path; AC-40 "stored slug wins"; ADD `allocateSlug` (Bot+[bot]→bot-2; +[bot,bot-2]→bot-3; Runner→runner-2). U `ci-workflow.test.ts`: AC-28 per slug+PR, slugs a/b differ; ADD AC-86 (`DEVDIGEST_DIR`, shared runner command); ADD AC-87 (job name) | AC-16, 28, 86, 87, 88 |
| A1.4 | server (ports, infra, app) | M `server/src/modules/ci/{types,repository,service,sync-service}.ts` · M `server/src/platform/errors.ts` · M `routes.ts` (comment) · M `server/test/helpers/fake-github-ci.ts` · M `server/test/{ci-export.it,ci-sync.it,github-ci-adapter}.test.ts` | See detail | onion-architecture, drizzle-orm-patterns, fastify-best-practices | security | C1, C3, C8, C17, C27, C28, C31 | See detail | AC-6, 35–40, 62, 84, 85, 88, NFR-6 |
| A1.5 | client | M `…/CiTab/ExportCiWizard/{helpers.ts,TargetStep.tsx,ExportCiWizard.tsx,ExportCiWizard.test.tsx}` · M `…/CiTab/CiTab.tsx` · M `client/messages/en/ci.json` | See detail | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | none | C9, C10, C12, C25 | See detail | AC-7, AC-83, AC-6 |

**A1.4 detail**
- types.ts: `StoredInstallation.manifestPath` → `slug`; `InstallationUpsert` + `slug` (keeps `manifestPath = agentPaths(slug).manifest`); `CiStore.findInstallationByRepo(repoId)` → `findInstallation(agentId, repoId)`; + `repoSlugs(repoId): Promise<string[]>`; upsert doc no longer mentions `CiRepoTakenError`.
- repository.ts: `findInstallation` filters both ids; `repoSlugs` selects `slug` by `repo_id`; `upsertInstallation` → `onConflictDoUpdate({ target: [agentId, repoId], set: {…same as today, never slug/agentId/repoId} })`, no `setWhere`, no `CiRepoTakenError`; DTO/stored mappers map `slug`.
- service.ts: `prepare` drops the repo-taken guard (order agent → repo → provider → runner); `existing = findInstallation(agent.id, repo.id)`; `slug = existing?.slug ?? allocateSlug(agent.name, await store.repoSlugs(repo.id))`; `Prepared.slug`. `export()`: `paths = agentPaths(p.slug)`; `open = findOpenPr(ref, paths.branch)`; `parent = open === null ? base : paths.branch`; list sequentially on `parent`: `paths.dir`, `${paths.dir}/agents`, `paths.skillsDir` (non-recursive port); `stale` = listed − bundle; `commitFiles({ branch: paths.branch, …, deletePaths: stale })`; `openPullRequest({ head: paths.branch, … })`; upsert with `slug`, `manifestPath: paths.manifest`. `exportZip` stores `slug` the same way.
- sync-service.ts: `listWorkflowRuns(ref, agentPaths(inst.slug).workflowFile, …)`.
- errors.ts: delete `CiRepoTakenError`. routes.ts: header comment → `devdigest/ci-<slug>`.
- Fake: `openPr` → `openPrs: Map<branch, {url}>`; `listPaths` tree = `ref === defaultBranch ? basePaths : (branchPaths ?? basePaths)`; `workflowRuns: Map<"repo|file", runs>` + `listedWorkflows: string[]`, falling back to `runs.get(repo)`; `addRun`/`addCompletedRun` optional `workflowFile`.
- ci-export.it: `openPrs` everywhere (cleared in `beforeEach`); AC-6 → "withdrawn / EC-5: agent B on A's repo → 200 on preview, export, zip; writes only `.devdigest/agent-b/`, shared runner, `devdigest-agent-b.yml`, on `devdigest/ci-agent-b`"; AC-35/36 branch `devdigest/ci-agent-a`; AC-37 A's and B's PRs open → A's URL, no new PR, B's entry unchanged; AC-39 every branch starts `devdigest/ci-`, never base; AC-40 rename + re-export keeps `agent-a` paths and branch; CR-1/CR-10a/b per-agent paths; ADD AC-84 (only the unlinked skill deleted, B's files present in base untouched); ADD AC-85 (nothing under `.devdigest/agent-b/`, B's workflow, or `devdigest/ci-agent-b`); ADD AC-88 ("Bot", "Bot!", "Runner" → `bot`, `bot-2`, `runner-2`; `bot-2` commit only under own paths, branch `devdigest/ci-bot-2`); NFR-6 on `openPrs`.
- ci-sync.it: ADD AC-62 two agents (zip-install "Agent C" on REPO_A; 2 runs under `devdigest-agent-a.yml`, 1 under `devdigest-agent-c.yml`; both files listed; 2 runs for A, 1 for C; delete C's installation in `finally`).
- github-ci-adapter.test: literals → `devdigest/ci-agent-a`, `devdigest-agent-a.yml`, `.devdigest/agent-a/agents` (consistency only).

**A1.5 detail**
- helpers.ts: `takenBy` → pure `otherAgentNames(repo, others): (string|null)[]`; add pure `repoAction(repo, installedRepos): 'update'|'install'`; `canContinueTarget` drops `isTaken`.
- ExportCiWizard.tsx: props `installedRepos: readonly string[]`, `otherAgents: readonly { repo; agent_name: string|null }[]` replace `takenRepos`; passed to TargetStep.
- TargetStep.tsx: option label `exportWizard.repoOptionUpdate|repoOptionInstall`; the `role="alert"` taken block → `role="status"` info line (`s.hint`) only when names exist: `exportWizard.otherAgents` (`{repo}`, `{agents}` joined ", ", null → `exportWizard.anotherAgent`).
- CiTab.tsx: `installedRepos={data?.installations.map((i) => i.repo) ?? []}`, `otherAgents={data?.taken_repos ?? []}`.
- ci.json: remove `repoTaken`; add `repoOptionUpdate` "{repo} — Update", `repoOptionInstall` "{repo} — Install", `otherAgents` "Also in CI in {repo}: {agents}"; `installCardBody` → "…from this agent's own devdigest/ci-… branch."
- ExportCiWizard.test.tsx: `open()` defaults `installedRepos={[]} otherAgents={[]}`; AC-3 option texts "… — Install"; AC-7 (installed repo shows Update, other Install, Continue enabled for both); AC-83 (B, C on billing-worker → "Also in CI in acme/billing-worker: B, C", Continue enabled; none for payments-api). `client/src/lib/ci.test.ts:72` unchanged.

### Skill rules per step
- A1.1 zod: change shape only in the `z.object` field list; keep `z.infer` types next to schemas; remove the enum member, no parallel union.
- A1.2 postgresql-table-design: `slug NOT NULL`; `(repo_id, slug)` leads with `repo_id`, so it also covers the FK and `repoSlugs`. drizzle-orm-patterns: generate with Drizzle Kit; never hand-edit SQL/meta.
- A1.3 onion-architecture: domain files have no I/O; `allocateSlug` takes the taken slugs as an argument.
- A1.4 onion-architecture: service depends only on `CiStore` and `GitHubClient`; new store methods declared in `types.ts`, implemented in `repository.ts`; no `*Row` leaves the repository. drizzle: conflict `target` = exactly the unique index columns. fastify: errors stay thrown `AppError`s.
- A1.5 frontend-ui-architecture: rules are pure functions in `helpers.ts`; data from existing `useCiOverview` via props. react-best-practices: derive during render, no state/effects. next: keep `"use client"`; types-only import from `@devdigest/shared` (C12). RTL: query by role and accessible text.

### Constraints added
- C17 (amended) Export lock stays per repository, in-process. DB backstops: unique `(agent_id, repo_id)` and `(repo_id, slug)`; `ci_installations_repo_uq` dropped.
- C27 A stored slug is never recomputed; only a first export calls `allocateSlug` (AC-40, D26(1), D28).
- C28 An export writes/deletes only `.devdigest/<own-slug>/**`, `.devdigest/runner/index.js`, `.github/workflows/devdigest-<own-slug>.yml`, on `devdigest/ci-<own-slug>`; stale listing only inside its own folder, on the tree the commit is built from (AC-84, AC-85).
- C29 No change to `agent-runner/src/**` or `reviewer-core/**`.
- C30 The new migration only from `cd server && pnpm db:generate`; 0000–0016 immutable; nothing applied; if drizzle-kit prompts, stop and report.
- C31 The upsert conflict target must match a unique index exactly.

### Acceptance criteria added
| Spec ID | Step | Checked by |
|---|---|---|
| AC-6 (withdrawn) | A1.1, A1.4 | ci-export.it "AC-6 withdrawn / EC-5"; ci-contracts error codes |
| AC-7 | A1.5 | ExportCiWizard.test "AC-7: Update/Install, Continue enabled" |
| AC-16 | A1.3 | ci-domain "AC-16" (per-agent paths) |
| AC-28 | A1.3 | ci-workflow "AC-28: slug + PR; two agents differ" |
| AC-35, AC-36 | A1.4 | ci-export.it "AC-35/36: devdigest/ci-agent-a" |
| AC-37 | A1.4 | ci-export.it "AC-37: B's open PR unchanged" |
| AC-38 | A1.4 | ci-export.it "AC-38" (resetToBase on the agent's branch) |
| AC-39 | A1.4 | ci-export.it "AC-39: devdigest/ci-*, never base" |
| AC-40 | A1.3, A1.4 | ci-domain "stored slug wins"; ci-export.it "AC-40" |
| AC-62 | A1.4 | ci-sync.it "AC-62: two agents in one repo" |
| AC-83 | A1.5 | ExportCiWizard.test "AC-83" |
| AC-84 | A1.4 | ci-export.it "AC-84"; CR-1/CR-10a/b |
| AC-85 | A1.4 | ci-export.it "AC-85" |
| AC-86 | A1.3 | ci-workflow "AC-86"; ci-domain workflow path |
| AC-87 | A1.3 | ci-workflow "AC-87" |
| AC-88 | A1.3, A1.4 | ci-domain `allocateSlug`; ci-export.it "AC-88" |
| NFR-6 | A1.4 | ci-export.it "NFR-6" |

Technical: AC-T7 vendor copies identical (V1) · AC-T8 exactly one new migration 0017 (drops `ci_installations_repo_uq`, adds `slug text NOT NULL`, creates the two unique indexes), none changed, none applied (V7) · AC-T9 no change in `agent-runner/src` or `reviewer-core` (V8) · AC-T10 no reference to the single-agent constants or the removed error (V6) · AC-T11 CI app/domain files import no outer rings (V9).

### Verification (for this amendment; run in order)
1. `diff -r server/src/vendor/shared client/src/vendor/shared` → nothing.
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'` (known pre-existing `git-adapter-safety.test.ts` failure excluded).
3. `cd server && pnpm exec vitest run .it.test`.
4. `cd agent-runner && npm run typecheck && npm test`.
5. `cd client && pnpm typecheck && pnpm test`.
6. `rg -n "CI_BRANCH\b|MANIFEST_DIR|WORKFLOW_FILE\b|WORKFLOW_PATH|MEMORY_PATH|manifestPathFor|CiRepoTakenError|ci_repo_taken|repoTaken|takenBy|devdigest-review\.yml" server/src client/src client/messages server/test` → nothing.
7. `git status --porcelain server/src/db/migrations` → only 0017 sql + snapshot added and `_journal.json` modified beyond the existing 0016 entries; show the 0017 SQL to the user.
8. `git diff --stat -- agent-runner/src reviewer-core` → nothing.
9. `grep -lE "drizzle-orm|db/schema|db/client|from 'fastify'" server/src/modules/ci/{service,sync-service,workflow,bundle,constants,types}.ts` → nothing.

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS1 | implementer | A1.1–A1.5 | all files in the Steps table | — | 1 |
| Integration | main session | — | — | WS1 | last |

### Risks
- `slug` is NOT NULL without default: 0017 fails if `ci_installations` has rows (the local table is empty now).
- The agent name goes into `jobs.review.name`, where Actions evaluates `${{ … }}`; author-controlled — for the security reviewer.
- Stale cleanup lists only the agent folder, `agents/`, `skills/` (non-recursive port); files hand-added deeper are not deleted. Accepted.
- A deleted agent frees its slug but leaves its files; a later agent with the same slug deletes them as stale in its own folder (consistent with AC-84).
- Two server processes exporting at once: the `(repo_id, slug)` index fails one with a 500. Single-process MVP (C17).
