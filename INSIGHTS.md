# Insights — cross-module

Non-obvious lessons for this module. Append-only, newest first inside each section.
Written via the `engineering-insights` skill — see `.claude/skills/engineering-insights/SKILL.md`.

## What Works
<!-- Approaches and solutions that worked here, verified in a session. -->

## What Doesn't Work
<!-- Dead ends and antipatterns: what was tried, why it failed, what to do instead. -->

## Codebase Patterns
<!-- Conventions and architectural decisions the code alone does not make obvious. -->

### 2026-12-05 · Blast radius (M4) has no route in this fork; `PrDetail.linked_issue` is never filled
**What:** Found while writing `specs/SPEC-02-pr-brief.md` (by reading code). The homework text says `GET /pulls/:id/blast` exists, but there is no `blast/` module, no route in `server/src/modules/index.ts` and no client blast card. Only `repoIntel.getBlastRadius(repoId, changedFiles)` (`server/src/modules/repo-intel/service.ts`), `client/messages/en/blast.json` and the stub MCP tool `mcp/src/tools/get-blast-radius.ts` exist; the facade returns no summary string. Likewise `PrDetail.linked_issue` is in the contract but the pulls route never sets it; linked issues are fetched only inside intent detection (`server/src/modules/intent/service.ts`), and the intent record keeps issue refs and titles, not issue text. **Why it matters:** Consumers (PR Brief, SPEC-02) must call `repoIntel` directly and build the blast summary in code, and must reuse or extract intent's issue gathering instead of reading `linked_issue`. **Where:** `server/src/modules/repo-intel/`, `server/src/modules/intent/service.ts`, `server/src/vendor/shared/contracts/platform.ts`

### 2026-12-05 · Project Context (M5) is half-built too; docs are labelled by index and resolved per repo
**What:** Found while writing `specs/SPEC-01-project-context.md` (by reading the code, not by running it). Several pieces exist but nothing connects them:
- the `PromptParts.specs` → `## Project context` slot (`reviewer-core/src/prompt.ts`);
- `RunTrace.specs_read` and `PromptAssembly.specs` in both contract copies;
- the `TraceBody` "Specs read" row;
- `SpecFile`;
- the client hooks `useContextFiles`/`useReindexContext` (`client/src/lib/hooks/core.ts`), which call `GET /repos/:id/context`, a route that does not exist;
- `client/messages/en/context.json`.

`run-executor.ts` hard-codes `specs_read: []`. Each doc block is labelled `spec-${i}`, not by its path, so the model cannot cite a document. The label also goes into the `wrapUntrusted` attribute unescaped. That is safe only while labels are constants. **Why it matters:**
- Reuse these pieces; don't recreate them.
- Escape the label before putting paths into it.
- Agents and skills are workspace-wide, but files live per clone, so attached paths must be resolved against the PR's repo at run time, and a missing path must be handled.
- The clone is reset (`reset --hard`) on every resync, so nothing can be written into it.

**Where:** `reviewer-core/src/prompt.ts` (`wrapUntrusted`, `assemblePrompt`), `server/src/modules/reviews/run-executor.ts`, `server/src/adapters/git/simple-git.ts`

### 2026-12-05 · `mcp/` is missing from `checks.mjs` and from the implementer's self-verify list
**Supersedes:** 2026-12-05 · A new top-level package must be added to the pr-self-review routing table
**What:** Besides `routing.md`, a new package also has to go into `PACKAGES` in `.claude/skills/pr-self-review/scripts/checks.mjs`. That map holds only `server`, `client`, `reviewer-core` and `e2e`, so a diff in `mcp/**` gets no typecheck and no `vitest related` in `/pr-self-review`. `.claude/agents/implementer.md` (Procedure 3 → Checks) also lists no `mcp` command, although `implementation-planner.md` does (`cd mcp && npm run typecheck && npm test`). **Why it matters:** An `mcp/` change can pass the pre-PR gate with a broken typecheck. When you add a package, update `routing.md`, `checks.mjs` `PACKAGES` and the implementer's check list together. **Where:** `.claude/skills/pr-self-review/scripts/checks.mjs` (`PACKAGES`), `.claude/agents/implementer.md`

### 2026-12-05 · `server/clones/` holds a full copy of this repo, so repo-wide globs return duplicates
**What:** The indexer clones the repos you add into `server/clones/<owner>/<repo>` (git-ignored by `.gitignore` `clones/`), and this repo itself has been added there (`server/clones/Ale0078/dev-digest`). As a result, `find`/Glob over `**/specs`, `**/INSIGHTS.md`, `.claude/**` or `**/SPEC-*.md` also return stale copies. **Why it matters:** Any "next free ID" or "all specs" scan, such as the `spec-creator` SPEC-NN numbering, must exclude `server/clones/**` (and `node_modules`), or it picks numbers and rules from an old snapshot. **Where:** `server/clones/`, `.claude/agents/spec-creator.md` (Hard rules → Scope of repo search)

### 2026-12-05 · A new top-level package must be added to the pr-self-review routing table
**What:** `.claude/skills/pr-self-review/references/routing.md` lists modules and path globs explicitly: `security`/`typescript-expert` globs and the "Module rules in every brief" list. A new package (`mcp/` in M4) matches only the built-in `correctness` lens and generic content triggers until it is added, so reviewer briefs miss its `CLAUDE.md` rules. M4 added `mcp/src/**` + `.mcp.json` to `security`, `mcp/src/**` to `typescript-expert`, and `mcp/CLAUDE.md` to the brief rules. The `implementer` cannot do this (it is barred from `.claude/**`), so the main session must. **Why it matters:** Put a "routing.md update (main session)" step into any plan that creates a package. **Where:** `.claude/skills/pr-self-review/references/routing.md`

### 2026-12-05 · M4 `mcp/` is a fifth package with its own zod 4; "latest review per agent" now has a fourth consumer
**What:** `@modelcontextprotocol/server` 2.4.0 (verified with `npm view`) depends on `zod ^4.2.0`, so `mcp/` runs zod 4 and does NOT import `@devdigest/shared` (even `import type` would typecheck the zod 3 contracts against zod 4). It re-declares the few API shapes in `mcp/src/adapters/schemas.ts` and `mcp/src/domain/types.ts` and `safeParse`s every response. It also carries its own `latestReviewPerAgent` (`mcp/src/domain/findings.ts`), next to the server `pulls/status.ts` and client `findings-summary/helpers.ts` copies. The server's seeded agents use provider `openrouter`, which the `MockLLMProvider` overrides (`openai`/`anthropic`) cannot serve, so `server/test/mcp-bridge.it.test.ts` creates its own `openai` agent via `POST /agents`. **Why it matters:** A change to the latest-per-agent rule, or to a field `mcp/` reads (`Review`, `RunSummary`, `PrMeta`, `Agent`, `Convention`), now also needs `mcp/` updated; the typecheck cannot catch it (no shared types), only `mcp/test/*` and the bridge test do. This closes the Open Question "MCP TS SDK v2 needs zod ^4.2". **Where:** `mcp/`, `server/test/mcp-bridge.it.test.ts`, plan `specs/plans/m4-devdigest-mcp.md`


### 2026-11-28 · Smart Diff was half-built too; "latest review per agent" now has a third consumer
**What:** Before Smart Diff, `SmartDiffRole`/`SmartDiff` (`contracts/brief.ts`), `SmartDiffResponse` (`review-api.ts`) and `prReview.smartDiff` i18n keys existed unused, with no route. The new `GET /pulls/:id/smart-diff` (`server/src/modules/smart-diff/`) computes `finding_lines` via the server `latestReviewPerAgent` (imported from `pulls/status.ts`), but the client `DiffTab` ignores `finding_lines` and derives counters/dots/inline cards from `usePrReviews` + the client `latestReviewPerAgent`, so they stay consistent with the cards and update through the existing `["reviews"]` invalidation. Classification order (check order boilerplate → tests → wiring → docs, core fallback) lives only in `smart-diff/constants.ts`; `classify.ts` is pure so it can filter files before prompt assembly later. **Why it matters:** A change to the latest-per-agent rule (e.g. excluding dismissed findings) now touches three places: PR-list counts, smart-diff `finding_lines`, and the Files changed indicators. **Where:** `server/src/modules/smart-diff/service.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`, plan `specs/plans/m4-smart-diff.md`

### 2026-11-27 · M3 intent was half-built like M2, and the `review_intent` model default was not cheap
**What:** Before M3, `pr_intent` (0000_init), the `Intent`/`PrIntentRecord` contracts, `ReviewRepository.upsertIntent/getIntent` and the `review_intent` feature-model key all existed, and none were wired. The default model was `openai/gpt-4.1`. `platform/model-router.ts` `routeModel('intent')` is an unused leftover; feature-model settings are the single source. M3 moved the accessors to `modules/intent/repository.ts`, reshaped `Intent` (`intent` → `summary`, + `risk_areas`; the DB column is still `intent`) and set the default to `openrouter/google/gemini-2.5-flash-lite`. The plan is `specs/plans/m3-intent-layer.md`. **Why it matters:** For any roadmap milestone, grep for its name in schema, contracts and `feature-models` first; parts are likely already there. **Where:** `server/src/modules/intent/`, `server/src/vendor/shared/contracts/{brief,platform}.ts`

### 2026-11-27 · Plans that only touch `.claude/**` cannot go to the `implementer` agent
**What:** `implementer.md` forbids edits to `.claude/**`, so a plan for new agents or skills comes back BLOCKED from it. The four agents test-writer, architecture-reviewer, plan-verifier and doc-writer were written by the main session after the user approved the plan. Note also that README roadmap M6 has a *product* feature called "Plan Verifier", unrelated to the `plan-verifier` subagent. **Why it matters:** Route `.claude/**` plans to the main session from the start, and say which "plan verifier" you mean. **Where:** `.claude/agents/implementer.md` (Hard rules), `.claude/agents/README.md` ("Which agent or tool when")

### 2026-11-26 · `renderSkillBlock` exists twice (reviewer-core and client); change both together
**What:** The skill format `### name\ndescription\n\nbody` is built by `renderSkillBlock` in `reviewer-core/src/prompt.ts`, which the run path uses, and by a mirror in `client/src/lib/skills.ts`, which the Preview tab and live token count use. The client has no `@devdigest/reviewer-core` alias. Each copy has a test pinning the exact string: `reviewer-core/test/skills.test.ts` and `client/src/lib/skills.test.ts`. **Why it matters:** Change one copy without the other and Preview stops matching what the agent receives, even though both test suites still pass. Update both functions and both tests. **Where:** the two files above

### 2026-11-26 · Skills (M2) are half-built already: DB, contracts and engine exist, wiring is missing
**What:** Before building skills, know what is already there. The tables `skills`, `skill_versions` and `agent_skills` exist. So do the `AgentsRepository` link methods, the `GET/POST /agents/:id/skills` routes, and the `Skill`/`AgentSkillLink`/`PromptAssembly.skills` contracts. reviewer-core `ReviewInput.skills` → `assemblePrompt` already builds the block, and `TraceBody` already renders it. What is missing: `ReviewRunExecutor.runOneAgent` never passes `skills`. There is no `src/modules/skills`. `AgentsService.setSkills/linkSkill` don't check that a skill belongs to the agent's workspace. `client/messages/en/skills.json` describes an older design with URL/community import. The sidebar items live in `client/src/vendor/ui/nav.ts`, a vendored path. **Why it matters:** Reuse these pieces instead of re-creating tables or contracts, and fix the cross-workspace link gap. The full plan is in `specs/M2-skills.md`. **Where:** `server/src/modules/reviews/run-executor.ts` (`runOneAgent`), `server/src/modules/agents/service.ts` (`setSkills`), `reviewer-core/src/prompt.ts` (`assemblePrompt`)

### 2026-11-21 · PR-list findings counts use "latest review per agent", and that rule exists in two places
**What:** `PrMeta.findings` (`GET /repos/:id/pulls`) counts severities only over each agent's newest `kind='review'` review: re-runs replace older ones, and agent-less reviews count separately. The hover popover in the list builds its finding list on the client from `usePrReviews`, using the same rule. So the rule is implemented twice: server `latestReviewPerAgent` in `server/src/modules/pulls/status.ts` and client `latestReviewPerAgent` in `client/src/components/findings-summary/helpers.ts`. **Why it matters:** If one copy changes (e.g. to exclude dismissed findings) and the other doesn't, the icon counts and the popover list disagree. Change both copies, and their tests, together. Note also that the homework mockups show this column and the Timeline icons as "already existing", but this starter repo had neither; they were added in this session. **Where:** `server/src/modules/pulls/routes.ts` (list route), `client/src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.tsx`

### 2026-11-21 · Per-run cost was removed once on purpose; `git show d45ab0d` is the map
**What:** Commit `d45ab0d` removed per-run cost from every layer: the `agent_runs.cost_usd` column (migration 0009), `RunStats`/`RunSummary.cost_usd`, `completeAgentRun`, and the drawer COST stat. reviewer-core never stopped computing it (`ReviewOutcome.costUsd`, OpenRouter `usage.cost` → `estimateCost` fallback). M1 brought it back via migration 0010. **Why it matters:** For any change to run usage or cost, start from that diff. It lists every file in the chain, and the data needs zero new LLM calls. **Where:** `server/src/modules/reviews/run-executor.ts` (`executeRuns` → `completeAgentRun`), `reviewer-core/src/review/run.ts` (`ReviewOutcome`)

## Tool & Library Notes
<!-- Dependency, tooling, and CI quirks. -->

### 2026-12-05 · A stopped subagent leaves half-done edits, and new uncommitted files have no git baseline to revert to
**What:** When a background `implementer` was stopped halfway through the SPEC-02 "remove blast" change, it had already rewritten `reviewer-core/src/brief.ts` and its test. The server stopped typechecking. Both files were untracked (no commit yet), so `git checkout` could not restore them. They were rebuilt exactly from the agent transcripts in `tasks/<agentId>.output` (JSONL). The originals came from the `sed -n` read output of the stopped agent and the heredoc `Write` of the agent that created them. The rebuild was checked by re-applying the stopped agent's edit script and diffing the result with the current file. **Why it matters:** Before stopping an agent, or before a scope change on uncommitted work, expect a mixed tree; run every package's typecheck right after the stop. Asking the user to commit stream results between waves gives a cheap revert point. Note that the `.output` transcripts live only for the session. **Where:** `/private/tmp/claude-*/<project>/<session>/tasks/*.output`

### 2026-12-05 · Passing test runs are cheap; an implementer's tokens go to the context it reads and to failure output
**What:** Measured on 2026-12-05: `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'` prints 34 lines / 1.5 KB (239 tests, 2.5 s), and `cd client && pnpm test` prints 98 lines / 5.9 KB (131 tests, 7.5 s). `--reporter=dot` barely changes this. Meanwhile, the implementer's mandatory reading for a full-stack step is about 55 KB: root + server + client `INSIGHTS.md` (16 + 11 + 12 KB), `TESTING.md`, and the `CLAUDE.md` files. On top of that come the full `SKILL.md` files that routing assigns, about 100 KB for a full-stack feature (e.g. `react-testing-library` 19 KB, `frontend-ui-architecture` 16 KB, `typescript-expert` 15 KB, `security` 14 KB). **Why it matters:** To cut implementer cost, trim what it loads (the plan already copies the per-step skill rules) and keep failure output short. Reporter flags on green runs save almost nothing. **Where:** `.claude/agents/implementer.md` (Procedure 1, 2.1, 3), `.claude/skills/pr-self-review/scripts/checks.mjs` (writes a full log and returns a 40-line `tail`)

### 2026-11-27 · Agents added to `.claude/agents/` mid-session are not callable until the session restarts
**What:** In this session neither `researcher` (staged earlier) nor the new `planner` showed up as Agent tool types: `Agent type 'planner' not found`. The workaround was `general-purpose` with a brief saying "act as the agent in `.claude/agents/<name>.md`". **Why it matters:** Live smoke tests of a new agent need a fresh session. Don't take a missing agent type as a broken frontmatter until you have restarted. **Where:** `.claude/agents/`

### 2026-11-26 · Worktree subagents start at a stale commit and need `npm ci` in reviewer-core before server typecheck
**What:** All four `isolation: "worktree"` agents in M2 got a worktree at an older commit (`83ea0b6`), not the current `labs/lab-2` HEAD. Each had to fast-forward or reset before it started work. In a fresh worktree, server `pnpm typecheck` fails with "Cannot find module 'openai'/'zod'" until `npm ci` runs in `reviewer-core/`, because the path alias compiles reviewer-core sources, which resolve deps from its own `node_modules`. **Why it matters:** Put `git log -1` against the expected base, plus `cd reviewer-core && npm ci`, in every worktree brief. **Where:** `server/tsconfig.json` (`@devdigest/reviewer-core` path), `.claude/worktrees/`

### 2026-11-24 · The pr-self-review gate hook goes live at once and inspects every Bash command's text
**What:** `.claude/settings.json` registers `.claude/skills/pr-self-review/scripts/gate.mjs` as a `PreToolUse` hook on `Bash`. It took effect in the same session as soon as the file was written. The first version regex-matched the raw command, so `echo`/heredoc/`node -e` test inputs that only mentioned `&& gh pr merge` were blocked with "no review recorded". The fix is that `gate.mjs` now strips heredoc bodies and quoted strings before matching (`executable`, `GATED`). **Why it matters:** If you change the gate, re-run its case table through `spawnSync` with the JSON passed via `input` (never inline in the command line), and keep both lists of cases: those that must block and those that must pass. The marker hash (`lib.mjs` → `diffState`) covers path and content of every changed or untracked file, so editing the skill's own untracked files also invalidates a recorded verdict. **Where:** `.claude/skills/pr-self-review/scripts/gate.mjs`, `scripts/lib.mjs`

## Recurring Errors & Fixes
<!-- Exact error text → root cause → fix. -->

## Session Notes
<!-- Dated summaries — only for sessions that produced at least one insight above. -->

## Open Questions
<!-- Unresolved or unverified — not yet safe to act on. -->

### 2026-12-05 · Subagents CAN spawn subagents by default; `Agent(type)` is ignored in subagent definitions
**Supersedes:** 2026-11-27 · Subagent permission semantics from the docs, not yet verified here
**What:** According to code.claude.com/docs/en/sub-agents (read by `researcher` on 2026-12-05, docs only, not tested by running anything):
- a subagent can spawn subagents up to three levels below the main conversation; `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` turns that off;
- the only way to block it is to leave `Agent` out of `tools`. The `Agent(type)` allowlist works only for `claude --agent` main-thread agents and is ignored in subagent files;
- frontmatter `hooks:` is supported (`PreToolUse`, `PostToolUse`, `Stop`), but it runs only after the workspace trust dialog has been accepted;
- `skills:` only preloads; the `Skill` tool can still load others;
- `memory:` adds Read/Write/Edit;
- the parent's mode overrides `permissionMode` for `bypassPermissions`, `acceptEdits` and auto mode. `plan` mode is NOT in the docs' list, contrary to the older entry.

**Why it matters:** `spec-creator` has `Agent` so that it can start `researcher` runs. Only its prompt keeps it to `researcher`, so it could in principle start `implementer`. If that matters, add a `PreToolUse` hook on `Agent` to its frontmatter. The older entry's **Where** points to `planner.md`, which is now `implementation-planner.md`. **Where:** `.claude/agents/spec-creator.md`, `.claude/agents/README.md` (the nesting note under Catalog)

### 2026-12-04 · MCP TS SDK v2 needs zod ^4.2, and the repo is on zod 3.25
**What:** Per the `researcher` report (GitHub API, not installed here): `@modelcontextprotocol/server` 2.x (v2 on `main`) depends on `zod ^4.2.0`, and its docs import `zod/v4`. `server/package.json` pins `zod ^3.25.76`, and the `@devdigest/shared` contracts are written in zod 3. It is unverified whether SDK v2 `registerTool` accepts schemas built from zod 3.25's `zod/v4` subpath, and what zod range SDK 1.x (`@modelcontextprotocol/sdk`) uses. **Why it matters:** For M4 `devdigest-mcp`, choose the SDK line and the zod strategy before planning. Don't pass `@devdigest/shared` schemas as tool `inputSchema` without checking this first. **Where:** `server/package.json`, `server/src/vendor/shared`, README roadmap M4

### 2026-11-27 · Subagent permission semantics from the docs, not yet verified here
**What:** Per code.claude.com/docs/en/sub-agents:
- a parent in `auto`, `acceptEdits`, `bypassPermissions` or `plan` mode overrides a subagent's `permissionMode`;
- `memory:` auto-enables Read/Write/Edit;
- `skills:` cannot preload a `disable-model-invocation` skill (e.g. `pr-self-review`);
- hooks in `.claude/settings.json` also fire inside subagents.

**Why it matters:** This is why the planner's read-only guarantee comes from `tools`/`disallowedTools` (Bash is limited only by its prompt), not from `permissionMode`. Confirm in a fresh session. **Where:** `.claude/agents/planner.md`
