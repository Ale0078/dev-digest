# Development Plan — SPEC-01 Project Context (M5)

> Produced by the `implementation-planner` subagent from `specs/SPEC-01-project-context.md`. The user asked for the plan
> without further review, so every clarifying question and recommendation below uses the planner's default.
> Status: **draft, awaiting user approval**.

**Goal:** Implement SPEC-01:
- list and preview the repo's Markdown documents;
- attach them in order to agents and skills;
- inject their current text into each run as one untrusted `## Project context` section;
- record what was injected in the trace and the Live Log.

**Spec:** `specs/SPEC-01-project-context.md` (approved 2026-12-05) · **Plan file:** `specs/plans/spec-01-project-context.md`

**Modules touched:** server · client · reviewer-core · shared-contracts (both `vendor/shared` copies)

**Execution mode:** multi-agent (the planner's recommendation; the user has not chosen yet). The single-agent variant is
listed under Execution.

**Context read:**
- root `CLAUDE.md`, plus `server/CLAUDE.md`, `client/CLAUDE.md` and `reviewer-core/CLAUDE.md`;
- `INSIGHTS.md` (root, server, client and reviewer-core) and `TESTING.md`;
- `.claude/skills/pr-self-review/references/routing.md`;
- `README.md#roadmap` (M5) and `docs/adr/`, which has no ADR for M5.

## Requirements
- SPEC-01/AC-1…AC-74 and NFR-1…NFR-11 as written in the spec (spec:74–275).
- AC-72 is a manual demonstration. NFR-4 and NFR-5 are measurements, and NFR-7 is an inspection.

## Findings from the requirements review
- **Already exists (partly):**
  - `SpecFile` (`server/src/vendor/shared/contracts/platform.ts:252-258`);
  - `useContextFiles`, which calls the missing `GET /repos/:id/context` (`client/src/lib/hooks/core.ts:123-129`);
  - the "Specs read" row in `TraceBody.tsx:39-51`, and the specs `PromptBlock` with expand and copy (`TraceBody.tsx:102-104`);
  - `context.json` `loadError` ("Couldn't load specs");
  - `shell.nav.context` (`client/messages/en/shell.json:20`);
  - `activeKeyFor` `/context` (`client/src/components/app-shell/helpers.ts:30`).
- **NFR-3 already met:** `@devdigest/ui` `Markdown` has no `rehype-raw` (`client/src/vendor/ui/primitives/Markdown.tsx:28-40`).
  Only a test is needed.
- **AC-43 already met by design:** FKs with `onDelete: 'cascade'`, as `agent_skills` does
  (`server/src/db/schema/agents.ts:51-65`).
- **AC-11, AC-57 and NFR-2 partly met:** `readContainedFile` (`server/src/platform/contained-read.ts:18-37`) checks realpath
  containment. It does not decode UTF-8 with `fatal`, its limit is 2 MB rather than the spec's 1 MB, and it cannot tell
  `missing` from `not_readable`.
- **Conflict between NFR-6 and AC-38, AC-59, AC-60 and D19:** counting the wrappers into the 24k block budget would let
  only two 8k documents through, while AC-60 expects three. Resolved by Q1.
- **Spec says "unchanged", but the route does not exist:** there is no server route for `POST /repos/:id/context/reindex`, so
  `useReindexContext` hits a 404. Out of scope.
- **Regression risk:** `server/test/prompt-callers.test.ts:20` and `server/test/prompt-structured.test.ts:19` pass
  `specs: string[]`. `pnpm typecheck` excludes `test/**`, so the shape change breaks them only at runtime (Step 3).
- **AC-12 vs NFR-7:** the sidebar label comes from the hard-coded `NAV[].label`, as in the Conventions precedent, not from i18n.
  The plan follows the precedent.
- **No glob library on the server:** `path.matchesGlob` is still experimental in Node 22 (see REC1).

## Decisions (defaults, not confirmed by the user)
- **Q1 Limits:** 8,000 and 24,000 are counted on the document text's tokens after truncation. The truncation notice and the
  `<untrusted>` wrappers are not counted. This makes AC-59, AC-60, AC-38 and D19 consistent. The NFR-6 wording in the spec
  should be clarified by the spec owner. The trace still records the exact block token count (AC-64).
- **Q2 Duplicate paths in `PUT …/context`:** 422, and nothing is stored. Precedent: `server/test/agents-skills.it.test.ts:131`.
- **Q3 "Used by N agents":** counts every agent in the workspace, direct or through an effective skill, whatever its
  `agents.enabled` value.
- **Q4 Skip reasons:** `missing` only when the file is absent. Escape via a symlink, a file over 1 MB, or invalid UTF-8 give
  `not_readable`. The scan skips symlinks, both files and directories (as `walk.ts:89` does).
- **Q5 Search roots:** env var `PROJECT_CONTEXT_ROOTS`, with patterns separated by `;` (the default glob contains commas).
  The default is `**/{specs,docs,insights}/**/*.md`. The startup error names `PROJECT_CONTEXT_ROOTS`.
- **REC1 accepted:** a small glob→RegExp helper (`**`, `*`, `?`, `{a,b}`, dot segments allowed) instead of a `picomatch` dependency.
- **REC2 accepted:** an in-memory token-count cache keyed by `(clonePath, path, size, mtimeMs)`, for NFR-4.
- **REC3 rejected:** keep the existing navigation when the repo changes in the sidebar. Accepting it would change scope.
- **REC4 accepted:** the truncation notice text lives in reviewer-core. A document is passed as `{ path, text, truncated }`.
- **REC5 accepted:** `wrapUntrusted` escapes `"`, `<` and `>` in **every** label. Today's labels are constants, so prompts stay
  byte-identical (AC-55).
- **REC6 accepted:** truncate to 8,000 tokens by binary search over characters, using the existing `Tokenizer.count`, so the
  port does not change.
- **Naming (planning choice):** the new trace fields are `RunTrace.specs_tokens`, `RunTrace.specs_skipped` and
  `prompt_assembly.specs_tokens`. All new server routes live in a new `project-context` module.

## Constraints
- **C1 Onion architecture** (`onion-architecture`):
  - the call order is routes → service → ports;
  - Drizzle is used only in `repository.ts`;
  - the service takes interfaces, not `Container`.
- **C2** New wiring goes only through a `Container` getter (`server/src/platform/container.ts:51-67`).
- **C3** Every route has a Zod schema. No hand-written `parse` (`server/CLAUDE.md`).
- **C4** Errors are `AppError` subclasses (`server/src/platform/errors.ts:7-17`).
- **C5 reviewer-core rules** (`reviewer-core/CLAUDE.md`):
  - prompt assembly happens only in reviewer-core;
  - reviewer-core does no I/O;
  - empty input produces an identical prompt.
- **C6** Do not weaken `wrapUntrusted` or `INJECTION_GUARD` (`reviewer-core/CLAUDE.md` → Do not touch).
- **C7** The two `vendor/shared` copies stay byte-identical. Then typecheck every package.
- **C8** Existing migrations are immutable. Create the new one only with `pnpm db:generate`. Applying it needs user approval.
- **C9** Tests that use `test/helpers/pg.ts` are named `*.it.test.ts`.
- **C10** A new trace field is written by all four writers and gets a read-time default (server INSIGHTS).
- **C11** Tests that read the trace use `waitForPrRuns`. Prompt assertions go through `MockLLMProvider.calls`.
- **C12** Client data goes only through `src/lib/hooks/*` → `api.ts`. Every string comes from next-intl.
- **C13** The drag source is the handle, never the row (client INSIGHTS).
- **C14 Client test style:** `fireEvent` plus `vi.mock` of the hooks, and the `wrapper` option for rerender. No MSW and no userEvent.
- **C15** If an existing component uses a new `useTranslations` namespace, extend the providers in that component's existing tests.
- **C16** Do not edit `src/vendor/**`. The one exception is `vendor/ui/nav.ts`.
- **C17** LLM prompt text stays in TS modules, not in `.md` templates.
- **C18 Packages:**
  - no relative imports across packages;
  - pnpm for server and client;
  - npm for reviewer-core.
- **C19** Exclude `server/clones/**` from searches.
- **C20** Do not change the existing mocks in `server/src/adapters/mocks.ts`. Add new test doubles instead.

## Reuse
- **reviewer-core slot:** the existing `specs` slot and `## Project context` section (`reviewer-core/src/prompt.ts:132-135,154`).
- **Containment check:** the realpath check in `server/src/platform/contained-read.ts:18-37`.
- **Walk pattern:** skip symlinks, posix relpath, sort (`server/src/modules/repo-intel/pipeline/walk.ts:89-121`).
- **File-reader precedent:** a function-port reader in `server/src/modules/conventions/types.ts:61-62` and `routes.ts:44-51`.
- **Effective skills:** `container.agentsRepo.effectiveSkills` returns them in link order
  (`server/src/modules/agents/repository.ts:295-316`).
- **Client hooks and messages:** `useContextFiles`, `client/messages/en/context.json`, `shell.json:20` and `app-shell/helpers.ts:30`.
- **SkillsTab** (`moveRow`, handle-only drag): `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/`.
- **`@devdigest/ui` components:** `Markdown`, `Drawer`, `Checkbox`, `EmptyState`, `ErrorState`, `Badge`.
- **`RunTraceDrawer/_components/PromptBlock`:** expand and copy already exist (AC-69).
- **Thin repo page template:** `client/src/app/repos/[repoId]/conventions/page.tsx`.

## Steps
| # | Module | Files (C create / M modify) | Change | Skills | Review lenses | Constraints | Tests | Covers |
|---|---|---|---|---|---|---|---|---|
| 1 | shared-contracts | M `server/src/vendor/shared/contracts/platform.ts` · M `…/contracts/trace.ts` · the same 2 files in `client/src/vendor/shared/contracts/` | `ContextDocType` enum; `SpecFile` += `type`, `tokens` (int, nullable), `readable`, `used_by`; `ContextFileList {files, roots, truncated, scanned_at}`; `ContextFileText {path, content, tokens}`; `ContextDocPath` (≤500 chars, ends in `.md`, not absolute incl. `\` and `C:`, no `..` segment); `ContextAttachmentsInput {paths ≤50, no duplicates}`; `AgentContext {paths, inherited[{path, skill_id, skill_name}]}`; `SkillContext {paths}`. Trace: `PromptAssembly.specs_tokens` nullish; `RunTrace.specs_tokens[{path, tokens}]` nullish; `RunTrace.specs_skipped[{path, reason: missing \| not_readable \| not_cloned \| truncated \| over_limit}]` nullish | zod | typescript-expert | C7 | M `server/test/contracts.test.ts` (`/etc/a.md`, `a/../b.md`, `a.txt`, 501 chars, 51 paths, duplicates → fail) | AC-1, 41, 63, 65, 70 |
| 2 | reviewer-core | M `reviewer-core/src/prompt.ts` · M `reviewer-core/src/review/run.ts` · M `reviewer-core/src/index.ts` | `ProjectContextDoc {path, text, truncated?}`; `PromptParts.specs` and `ReviewInput.specs` become `ProjectContextDoc[]`; `wrapUntrusted` escapes `"`/`<`/`>` in the label (REC5); each document gets its own block with `source=<path>` and, when `truncated`, a notice inside the block (REC4); a trusted `PROJECT_CONTEXT_RULE` (cite the document path in the rationale) is added to the system message only when there is ≥1 document; export the type | — | security, typescript-expert | C5, C6, C17 | M `reviewer-core/test/prompt.test.ts`: one heading and one block per document; escaped label `specs/a"><x.md`; `</untrusted>` in the text closes once; the rule only with documents; empty list ≡ omitted; truncation notice | AC-52, 53, 54, 55, 59 (notice), NFR-11 |
| 3 | server | M `server/test/prompt-callers.test.ts` · M `server/test/prompt-structured.test.ts` | Switch the `specs` fixtures to `{path, text}` | — | — | C11 | (the update itself) | technical |
| 4 | server | M `server/src/platform/config.ts` | `PROJECT_CONTEXT_ROOTS` (`;`-separated, default glob); `parseSearchRoots` throws an error naming `PROJECT_CONTEXT_ROOTS` for an empty pattern, an absolute path, or a `..` segment; `AppConfig.contextSearchRoots: string[]` | fastify-best-practices, onion-architecture, zod | security | C2 | C `server/test/project-context-helpers.test.ts` (config: `/etc/**/*.md`, `a/../**/*.md` and `''` throw with the name; the default is accepted) | AC-7 |
| 5 | server | C `server/src/db/schema/project-context.ts` · M `server/src/db/schema.ts` · C `server/src/db/migrations/0013_*.sql` + meta (generated) | `agent_context_docs(agent_id uuid FK agents ON DELETE CASCADE, path text NOT NULL CHECK (length(path) <= 500), order int NOT NULL, PK(agent_id, path))`; `skill_context_docs` the same with an FK to skills; `cd server && pnpm db:generate` | drizzle-orm-patterns, postgresql-table-design, onion-architecture | security | C8 | in Step 12 | AC-30, 42, 43, 45 |
| 6 | server | M `server/src/platform/contained-read.ts` · C `server/src/adapters/clone-docs/index.ts` | `readContainedText(root, rel, {maxBytes})` → `{ok: true, text} \| {ok: false, reason: 'missing' \| 'not_readable'}` (realpath containment, fatal `TextDecoder`, a NUL byte or > maxBytes → `not_readable`); `scanCloneDocs(root, match)` → posix-sorted `{path, size, mtimeMs}[]`, which skips symlinks, `node_modules` and `.git` and walks dot-directories | onion-architecture, fastify-best-practices | security | C1, C19 | M `server/test/contained-read.test.ts` (escape → `not_readable`, invalid UTF-8, > 1 MB, missing); walk cases in the Step 12 fixtures | AC-2, 3, 5, 11, 57, NFR-2 |
| 7 | server | C `server/src/modules/project-context/constants.ts` · C `…/helpers.ts` | Constants (8000, 24000, 2000, 1 MB, 50, 500, `LOG_PREFIX = 'project context:'`); `compileRoots` (REC1); `docTypeOf` (nearest segment, else `docs`); `orderRunDocs(agentPaths, skills[])` with dedupe by first occurrence; `truncateToTokens(text, max, count)` (REC6); `applyBudget` (Q1: stop at the first document that pushes the sum over 24k and mark it and every later one `over_limit`); `formatContextLog` | onion-architecture | security | C1 | `project-context-helpers.test.ts`: the AC-4 cases; glob matches `.devdigest/specs/a.md`; dedupe; 4×8000 → 3; 9500 → 8000 + truncated | AC-4, 49, 50, 59, 60, NFR-6 |
| 8 | server | C `…/project-context/types.ts` · C `…/repository.ts` | Ports: `ContextStore` (`getRepo(ws, id)` → `{id, clonePath}`; `agentExists`/`skillExists(ws, id)`; `get/setAgentPaths` and `get/setSkillPaths`, where set is a transaction of delete + insert; `skillPaths(skillIds)`; `usedByCounts(ws)` = distinct agents per path, direct ∪ via `agent_skills.enabled ∧ skills.enabled`), `CloneDocs`, `EffectiveSkillsSource`, `TokenCounter`. The Drizzle implementation maps rows to domain types | drizzle-orm-patterns, onion-architecture | security | C1, C4 | in Step 12 | AC-9, 17, 30, 45, 51 |
| 9 | server | C `…/project-context/service.ts` · M `server/src/platform/errors.ts` | `RepoNotClonedError` (`REPO_NOT_CLONED`, 409). Service methods: `list` (scan, match, cap at 2000 and set `truncated`, read ≤1 MB, tokens through the cache (REC2), `used_by`, `scanned_at`); `file` (the path must be in the current list, else `NotFoundError`); `getAgent`/`putAgent` (inherited documents in `effectiveSkills` order); `getSkill`/`putSkill`; `forRun({agentId, skills, clonePath})` → `{docs, read[{path, tokens}], skipped[], attachedCount}` (no clone → every document `not_cloned`) | onion-architecture | security | C1, C4 | in Step 12 | AC-1, 5, 6, 8, 10, 11, 17, 30, 34, 45, 48–51, 57–60, 65 |
| 10 | server | C `…/project-context/routes.ts` · M `server/src/modules/index.ts` · M `server/src/platform/container.ts` | `GET /repos/:id/context`; `GET /repos/:id/context/file?path=` (zod querystring, `ContextDocPath`); `GET`/`PUT /agents/:id/context`; `GET`/`PUT /skills/:id/context` (body `ContextAttachmentsInput`). Each route calls `getContext` and one service method. A `Container.projectContextService` getter wires the repository, `scanCloneDocs`, `readContainedText`, `agentsRepo`, `tokenizer` and `config.contextSearchRoots` | fastify-best-practices, onion-architecture, zod, security | typescript-expert | C1–C4 | in Step 12 | AC-1, 8, 9, 10, 11, 30, 41, 45 |
| 11 | server | M `server/src/modules/reviews/run-executor.ts` · M `server/src/platform/trace-builder.ts` · M `server/src/modules/reviews/repository/run.repo.ts` | In `runOneAgent`, after `effectiveSkills` and outside the `repoIntelOn` gate, call `forRun`. If `attachedCount > 0`, write one `runLog.info('project context: N docs · T tok · skipped: p (reason), …')`. Pass `specs` only when the list is non-empty. Success trace: `specs_read` = injected paths, `specs_tokens`, `specs_skipped`, `prompt_assembly.specs_tokens = count(assembly.specs)` or null. `traceFromBuffer`, `buildRunTrace` and `emptyPromptAssembly` write `[]` or null. `getRunTrace` defaults to `?? null` | onion-architecture, fastify-best-practices | security, typescript-expert | C5, C10, C11 | Step 12 | AC-48–51, 56–58, 61–66, 71, NFR-1, 9, 10 |
| 12 | server | C `server/test/project-context.it.test.ts` · C `server/test/run-project-context.it.test.ts` | Integration tests on a `mkdtemp` clone with `clonePath`: the list, file and attachment routes; a second workspace for the 404s; runs checked through `MockLLMProvider.calls` and `waitForPrRuns`; AC-61 with a test-local gated `LLMProvider` wrapper (C20); a pre-feature trace inserted raw | — | — | C9, C11, C20 | (the tests themselves) | AC-1–3, 5, 6, 8–11, 17, 30, 41–43, 45, 48–51, 56–66, 71, NFR-1, 2, 6, 9, 10 |
| 13 | client | M `client/src/lib/types.ts` · M `client/src/lib/hooks/core.ts` · C `client/src/lib/hooks/context.ts` · M `client/src/lib/hooks/index.ts` · M `client/src/lib/hooks/skills.ts` · C `client/src/lib/project-context.ts` · C `client/src/lib/project-context.test.ts` | `useContextFiles` returns `ContextFileList` (`useReindexContext` is not touched). New hooks: `useContextFile`, `useAgentContext`, `useSetAgentContext`, `useSkillContext`, `useSetSkillContext` (invalidate `["context"]`, plus `["agent-context"]` on a skill save). `useSetAgentSkills` also invalidates `["agent-context", agentId]`. Pure helpers: mirrored constants, `groupByFolder`, `filterByPath`, `buildAttachRows` (attached rows in saved order, then the rest in path order, plus missing rows), `moveRow`, `moveBy`, `estimateTokens` (dedupes inherited documents), `droppedByBudget`, `serializePreview` | frontend-ui-architecture, react-best-practices, react-testing-library | security, typescript-expert | C12, C14 | `project-context.test.ts`: order b, a, c; 120 + 197 + an inherited duplicate → 317; 4×8000 drops the 4th; serialize | AC-14, 24, 27, 31, 35, 38, 46, 74 |
| 14 | client | C `client/src/components/project-context/ContextAttachList/` (tsx, styles, test) · C `…/DocPreviewDrawer/` (tsx, test) · C `…/DocTypeBadge/` · M `client/messages/en/context.json` | A shared attach list that takes props only: handle-only drag; Move up and Move down buttons; a checkbox, disabled when not readable; name, folder and type badge; "not readable", "truncated" (> 8000) and "missing" badges, with Remove on missing rows; Preview; filter. The drawer shows `useContextFile` output rendered with `Markdown`, plus the token count | frontend-ui-architecture, react-best-practices, react-testing-library | security | C12, C13, C14 | Row elements; keyboard Move up with Enter; drag swaps rows; disabled checkbox; badges; drawer heading and tokens; `<script>` and `<img onerror>` render as text | AC-22, 25, 27–29, 35–37, NFR-3, NFR-8 |
| 15 | client | C `client/src/app/repos/[repoId]/context/page.tsx` · C `…/context/_components/ContextView/` (+ `DocList`, `DocPreview`, helpers, test) · M `client/src/vendor/ui/nav.ts` · C `client/src/components/app-shell/Sidebar.test.tsx` · M `client/messages/en/context.json` | A thin page, like conventions. The view has the grouped list, search, Refresh (`refetch`), read-only roots, the footer "Indexed: N files · M tokens total · last <time>", the not-cloned, no-docs, error + Retry and truncated states, a Markdown preview pane, and "Used by N agents". Add a WORKSPACE `context` item → `/repos/:repoId/context` to NAV | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C12, C14, C16 | `ContextView.test`: AC-13, 14, 15, 16, 17 (render), 18, 19 (409), 20, 21, 23, 73; `Sidebar.test`: the link `/repos/r1/context` | AC-12–21, 23, 73 |
| 16 | client | M `AgentEditor/constants.ts` · M `AgentEditor/AgentEditor.tsx` · C `AgentEditor/_components/ContextTab/` (tsx, styles, test) · M `AgentEditor/AgentEditor.test.tsx` · C `SkillDetail/_components/ContextTab/` (tsx, test) · M `SkillDetail/constants.ts` · M `SkillDetail/SkillDetail.tsx` · M `SkillDetail/SkillDetail.test.tsx` · M `client/messages/en/agents.json` · M `client/messages/en/skills.json` (under `client/src/app/agents/[id]/_components/` and `client/src/app/skills/[id]/_components/`) | Agent tab: the header "N of M attached"; ≈ tokens; the per-chunk note for `map-reduce` and `auto`; the untrusted + provider notice; inherited read-only rows "via <skill>"; the over-budget warning; the no-active-repo state; Save, plus error + Retry that keeps the selection. Skill tab: the heading "Project context to use"; "N attached"; "Serializes as"; the inheritance notice; ≈ tokens | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | security | C12–C15 | `ContextTab` tests that follow each spec Verify line; extend the providers in the `AgentEditor` and `SkillDetail` tests | AC-24, 26, 30 (UI), 31–34, 38–40, 44, 46, 47, 74 |
| 17 | client + docs | M `RunTraceDrawer/_components/TraceBody/TraceBody.tsx` · M `…/TraceBody.test.tsx` · M `client/messages/en/runs.json` · M `server/README.md` · M `client/README.md` · M `reviewer-core/README.md` (if it documents `specs`) | "Specs read" shows each path with its tokens ("—" when absent); a skipped list with reasons; the prompt row label "Project context — attached specs (untrusted)" with `specs_tokens` meta; update the API and route maps | frontend-ui-architecture, react-best-practices, react-testing-library | security | C12, C14 | `TraceBody.test`: two documents with tokens; a `missing` reason; label plus copy to the clipboard; an old fixture → "—" | AC-67–70 |

## Skill rules per step
- **Step 1 · zod:**
  - declare string checks in the schema;
  - use `z.enum` for the reason;
  - make the trace fields `.nullish()`, because old jsonb lacks them;
  - export both the schema and the `z.infer` type;
  - check duplicates with a `refine` that has a message and does not throw.
- **Step 4:**
  - the config is platform code, so the service gets the roots as a value and never reads `process.env`;
  - fail fast at startup;
  - parse the variable once in `EnvSchema`.
- **Step 5:**
  - snake_case names;
  - `TEXT` with a `CHECK` instead of varchar;
  - the FK is the leading PK column, so it needs no extra index;
  - export the new schema file from `schema.ts`;
  - run `generate` only, never `push` or `migrate`.
- **Step 6:** filesystem access lives in an adapter or in platform code, behind a function port. No fastify import.
- **Step 7:** pure domain code with no I/O. `count` is passed in as an argument.
- **Step 8:**
  - replace the set with `db.transaction` (delete, then insert);
  - select only the columns you need;
  - ports live in `types.ts`;
  - no `*Row` type leaks out of the repository.
- **Step 9:**
  - the constructor takes ports, not `Container`;
  - it throws only `NotFoundError` and `RepoNotClonedError`;
  - no `new …Repository`.
- **Step 10:**
  - use `withTypeProvider<ZodTypeProvider>()` with `params`, `querystring` and `body` schemas;
  - each route makes one service call and has no Drizzle code;
  - check the workspace of every id (404);
  - no file content in error bodies.
- **Step 11:**
  - the executor calls `container.projectContextService`;
  - no new `db/schema` imports in `run-executor.ts`;
  - `RunTraceSchema.parse` stays the write-time validation.
- **Step 13:**
  - pure functions go in `lib/project-context.ts`;
  - query keys are `["context", repoId]`, `["agent-context", id]` and `["skill-context", id]`;
  - invalidation goes in the mutation; the toast goes at the call site;
  - do not copy server data into `useState`.
- **Step 14:**
  - shared under `src/components/project-context/`, because both tabs use it;
  - derive rows during render, with no `useEffect` sync;
  - keep each component at most 200 lines;
  - query with `getByRole`.
- **Step 15:**
  - `'use client'` and `useParams`;
  - a thin page, with the view in `_components/ContextView/`;
  - search is local state;
  - one test per user flow.
- **Step 16:**
  - the edited selection is `null | rows`, as in SkillsTab;
  - the tab state is in `?tab=`;
  - route-local wrappers call the hooks and pass props to the shared list.
- **Step 17:**
  - no new state;
  - the label comes from i18n;
  - mock `navigator.clipboard.writeText` and check its argument.

## Execution
**Multi-agent (selected by default):**

| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS1 | implementer | 1, 2, 3 | both `vendor/shared/contracts/{platform,trace}.ts`, `reviewer-core/src/**`, `reviewer-core/test/prompt.test.ts`, `server/test/{prompt-callers,prompt-structured,contracts}.test.ts` | — | 1 |
| WS2 | implementer | 4–12; the server and reviewer-core README part of 17 | `server/src/**` except `vendor/shared`, the new server tests, `server/README.md`, `reviewer-core/README.md` | WS1 | 2 |
| WS3 | implementer | 13–17 (the client part) | `client/src/**` except `vendor/shared`, `client/messages/en/*.json`, `client/README.md` | WS1 | 2 |
| Integration | main session | — | — | all | last |

Each brief lists the other streams' files as "owned elsewhere". WS2 and WS3 run only their own typecheck and step tests.
The full suites run in Integration.

**Single-agent alternative:** one `implementer` runs Steps 1–17 in order, and the main session then does the integration.

## Contract changes
- **Both copies, changed:** `SpecFile`.
- **Both copies, new:** `ContextDocType`, `ContextFileList`, `ContextFileText`, `ContextDocPath`, `ContextAttachmentsInput`,
  `AgentContext`, `SkillContext`. Consumers: `client/src/lib/hooks/core.ts`, `client/src/lib/types.ts` and the new server module.
- **Both copies, new and nullish:** `PromptAssembly.specs_tokens`, `RunTrace.specs_tokens`, `RunTrace.specs_skipped`.
  Consumers: reviewer-core, `run-executor`, `trace-builder`, `run.repo` and `TraceBody`.
- **reviewer-core:** `PromptParts.specs` and `ReviewInput.specs` change from `string[]` to `ProjectContextDoc[]`.

## Migrations
- Needed: yes. Edit `server/src/db/schema/project-context.ts` and `schema.ts`. Expected tables: `agent_context_docs` and
  `skill_context_docs`, each with a `PRIMARY KEY(owner_id, path)`, `CHECK(length(path) <= 500)` and an FK with `ON DELETE cascade`.
- ⚠ Generate it only (`pnpm db:generate`). Applying it needs the user's approval.

## Verification (run in this order)
1. `diff -r server/src/vendor/shared client/src/vendor/shared` must print nothing.
2. `cd reviewer-core && npm run typecheck && npm test`
3. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`
4. `cd server && pnpm exec vitest run .it.test` (needs Docker)
5. `cd client && pnpm typecheck && pnpm test`. If you see `does not satisfy the constraint 'AppRoutes'`, the `.next` folder
   is stale; regenerate it with `pnpm build`.
6. Optional, done by the user: AC-72 (needs a real LLM key, paid), the NFR-4 and NFR-5 timings on a generated clone, and
   `./scripts/e2e.sh`.

## Acceptance criteria (definition of done)
| Check | Proves (SPEC-01) | Checked by |
|---|---|---|
| AC1 Document list, filters, types, limits, no-clone and 404s | AC-1–3, 5, 6, 8, 9, 17, NFR-2 | `server/test/project-context.it.test.ts` |
| AC2 Type rule and glob | AC-4 | `server/test/project-context-helpers.test.ts` "docTypeOf" |
| AC3 Search roots validated at startup | AC-7 | `project-context-helpers.test.ts` "rejects invalid PROJECT_CONTEXT_ROOTS" |
| AC4 File route and traversal | AC-10, 11, NFR-2 | `project-context.it.test.ts` |
| AC5 Attachment persistence | AC-30, 41, 42, 43, 45 | `project-context.it.test.ts` |
| AC6 Prompt shape | AC-52–55, NFR-11 | `reviewer-core/test/prompt.test.ts` |
| AC7 Run injection | AC-48–51, 56–61, NFR-1, NFR-6 | `server/test/run-project-context.it.test.ts` |
| AC8 Trace and log | AC-62–66, 71, NFR-9, NFR-10 | `run-project-context.it.test.ts` |
| AC9 Project Context page | AC-12–21, 23, 73, NFR-3 | `ContextView.test.tsx`, `Sidebar.test.tsx`, `DocPreviewDrawer.test.tsx` |
| AC10 Context tabs | AC-22, 24–29, 31–40, 44, 46, 47, 74, NFR-8 | `ContextAttachList.test.tsx`, both `ContextTab.test.tsx`, `src/lib/project-context.test.ts` |
| AC11 Trace UI | AC-67–70 | `TraceBody.test.tsx` |
| AC12 i18n | NFR-7 | inspection: no literal UI strings in the new components |
| AC13 Manual citation | AC-72 | demonstration by the user |
| AC14 Measurements | NFR-4, NFR-5 | analysis by the user |
| AC15 Mirrored contracts; every package typechecks | technical | Verification 1–5 |

## Out of scope
- Spec changes, including the NFR-6 wording (see Q1): the spec owner.
- Architecture and security review: separate agents.
- `/pr-self-review`, commit, push, and applying migration 0013: the user.
- `POST /repos/:id/context/reindex` and `useReindexContext`: not changed.

## Risks / open questions
- **NFR-4:** the first scan of 2,000 large documents with js-tiktoken may take more than 2 s. The REC2 cache only helps
  repeated requests.
- **Duplicated constants:** the 8k/24k values and the budget logic exist on the client and on the server. Each copy gets a
  comment that points to the other.
- **Legacy import:** `run-executor.ts` already imports `db/schema`. Do not refactor it here.
- **Test noise:** `AgentEditor.test.tsx` and `SkillDetail.test.tsx` log `MISSING_MESSAGE` until the `context` namespace is
  added to their providers (C15).
