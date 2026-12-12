# Development Plan: Line-numbered diff in the review prompt

> Written by the `implementation-planner` subagent from the main-session brief (2026-12-12). The user answered the
> requirements review on 2026-12-12: Q1–Q5 take the defaults, REC1–REC4 are accepted, REC5 is a follow-up, and the
> execution mode is single-agent. Status: **approved by the user on 2026-12-12** (gate: SPEC-03 amendment via spec-creator first, option a).

## Implementation Plan — Line-numbered diff in the review prompt
**Goal:** Every diff the review model sees (single-pass and map-reduce chunks, in studio reviews and eval runs) shows
the new-side line number of each added and context line in a fixed-width gutter. Removed lines get no number. A
trusted system rule tells the model to cite those numbers. Grounding, scoring, stored diffs and the `UnifiedDiff`
type stay unchanged.
**Requirements source:** the brief below, plus the user's answers of 2026-12-12 · **Plan file:** `specs/plans/line-numbered-diff.md`
**Execution mode:** single-agent · **Branch:** `homeworks/l-6` (current)
**Modules touched:** reviewer-core, docs. The server is touched only as an alias dependent for verification, with no
code change.

**Why (verified 2026-12-12 on real eval runs):** the engine passes the raw unified diff to the model
(`reviewer-core/src/review/run.ts`, `assemblePrompt({ ...promptParts, diff: input.diff.raw })`). The model counts
new-side lines from the `@@` header itself and drifts ±2–6 lines on long hunks; grounding only checks that a range
intersects a hunk, so wrong lines pass. SPEC-03 `must_find` expectations (strict overlap) then miss for General
Reviewer and API Contract Reviewer although the right issue is reported (e.g. real SQL injection at `report.ts:36–37`,
findings at 28, 30–32, 33–35, 35–38).

### Gate before implementation (user / spec-creator, not the implementer)
- `specs/SPEC-03-eval-pipeline.md:42` lists "Changes to the review engine, its grounding rule, or to `mcp/` tools" as
  a Non-goal. Shipping this change in `homeworks/l-6` with SPEC-03 needs a spec amendment by the user via
  spec-creator. The implementer must not edit any spec.

### Requirements
- R1 The model sees the new-side line number of every added and context line in the diff it reviews, as a
  fixed-width gutter. Removed lines carry no new-side number.
- R2 The prompt tells the model to cite those numbers.
- R3 It applies to single-pass and map-reduce chunks, so normal reviews and eval runs
  (`server/src/modules/eval/executor.ts` → `reviewPullRequest`) both benefit.
- R4 Grounding, scoring, the stored diff (`eval_cases.input_diff`, `pr_files.patch`) and the `UnifiedDiff` type stay
  unchanged. Only the text rendered into the prompt changes.
- R5 Update `docs/agent-prompts/README.md` where needed, and keep the other consumers of the rendered diff and the
  prompt-text tests correct.
- R6 Keep token cost (gutter width) and map-reduce chunk slicing in mind.
- R7 SPEC-03 needs a Non-goal amendment by the user. The spec is not edited here.

### Decisions taken
- Q1 (where the cite rule lives) → a new trusted constant `DIFF_LINE_NUMBERS_RULE` in `reviewer-core/src/prompt.ts`.
  It is added to the system message, before `INJECTION_GUARD`, only when the new opt-in `PromptParts.numberedDiff` is
  `true`. `reviewPullRequest` always sets it. `TASK_RULES` (`server/src/modules/reviews/helpers.ts`) is unchanged.
- Q2 (format) → `<n right-aligned to width W><space><original diff line, unchanged>`.
  - `W` is the digit count of the largest new-side line number in that file's hunk headers
    (`newStart + newLines - 1`, at least 1).
  - Removed lines get `W` spaces plus one space instead of a number.
  - Lines outside a hunk body stay unchanged: `diff --git`, `index`, `---`, `+++`, `@@ …`, mode lines and
    `Binary files`.
- Q3 (odd lines) → inside a hunk, while the header's old/new counts are not used up:
  - a `+` line or a line starting with a space gets the next new-side number;
  - a `-` line gets a blank gutter and uses up one old-side line;
  - `\ No newline at end of file` and an empty `""` line get a blank gutter and use up nothing.

  Once both counts are used up, lines are output unchanged until the next `@@` or `diff --git`. The server parser is
  not changed.
- Q4 (trace) → `ReviewOutcome.assembly` (the run trace) holds the numbered diff, in single-pass and in the map-reduce
  whole-diff assembly.
- Q5 (real-world check) → deterministic unit tests, plus an optional, paid, manual SPEC-03 eval re-run by the user
  (Verification step 5).
- REC1 accepted: a pure renderer in a new `reviewer-core/src/review/numbered-diff.ts`, applied in `run.ts` after
  `sliceDiff`, not inside `assemblePrompt`.
- REC2 accepted: the renderer is not exported from `reviewer-core/src/index.ts`.
- REC3 accepted: per-file gutter width.
- REC4 accepted: a dated note in `docs/agent-prompts/README.md` that eval runs from before and after this change are
  not directly comparable. No engine version is added to the eval config snapshot.
- REC5 rejected for this plan: fixing `server/src/adapters/git/diff-parser.ts` (it counts `\` and `""` lines as
  context) is a follow-up.

### Constraints
- C1 reviewer-core stays pure: no DB, fs, GitHub, env or clock. The renderer is a function from string to string.
  Source: `reviewer-core/CLAUDE.md` → Conventions.
- C2 Do not change `groundFindings`, `buildLineIndex`, `scoreFromFindings`, `selectMode` or `sliceDiff`. Do not weaken
  `INJECTION_GUARD` / `wrapUntrusted`. The numbered diff still goes through `wrapUntrusted('diff', …)` in
  `assemblePrompt`. Sources: `reviewer-core/CLAUDE.md` → Do not touch; R4.
- C3 Without `numberedDiff: true`, `assemblePrompt` output (messages and assembly) is byte-identical to today. Source:
  `reviewer-core/CLAUDE.md` → Conventions.
- C4 No change to `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, DB schema or migrations.
- C5 Do not edit the server shims `server/src/platform/prompt.ts` / `server/src/modules/reviews/helpers.ts`.
- C6 No new relative cross-package imports in `reviewer-core/src`. Tests may keep using the existing
  `../../server/src/adapters/mocks.js` import, but must not change existing mocks.
- C7 Any reviewer-core change must also pass `pnpm typecheck` in `server`.
- C8 Use npm in reviewer-core and pnpm in server.
- C9 Do not export the renderer from `reviewer-core/src/index.ts` (REC2).
- C10 Do not edit `docs/agent-prompts/{general,security,performance,test-quality}-reviewer.md`.
- C11 Do not change `server/src/adapters/git/diff-parser.ts` (REC5 deferred; R4).
- C12 No commit, push, migration or spec edit.
- C13 Unit tests follow `unit-testing`. `reviewer-core/test/*.test.ts` use `MockLLMProvider` and assert on
  `llm.calls`.

### Reuse
- `reviewer-core/src/intent.ts` walks `diff.raw` line by line inside reviewer-core; use the same approach
  (`reviewer-core/INSIGHTS.md` → "read it from `diff.raw`").
- `server/src/adapters/git/diff-parser.ts`: the hunk-header regex `/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/`.
  Copy the anchored pattern (omitted counts default to 1); do not import it (C6).
- `reviewer-core/src/prompt.ts`: the optional trusted rules (`SCOPE_RULES`, `PROJECT_CONTEXT_RULE`) joined in front
  of `INJECTION_GUARD`. Add the new rule to the same `rules` array.
- `reviewer-core/test/run.test.ts`: the existing single-pass engine test with `MockLLMProvider` + `MockGitClient`.
  `MockGitClient` takes `{ diff: raw }`, which gives a multi-file diff for map-reduce without touching mocks.

### Steps
| # | Module | Files | Change | Skills to apply | Review lenses | Constraints | Tests | Covers |
|---|---|---|---|---|---|---|---|---|
| 1 | reviewer-core | C `reviewer-core/src/review/numbered-diff.ts` | `export function renderNumberedDiff(raw: string): string`, per Q2/Q3: per-file width, header lines unchanged, gutter only on hunk-body lines, cursor bounded by the header counts. Never throws: any line it does not understand is output unchanged. | security, unit-testing | typescript-expert | C1, C2, C9, C11 | C `reviewer-core/test/numbered-diff.test.ts` | R1, R6 |
| 2 | reviewer-core | M `reviewer-core/src/prompt.ts` | Add `DIFF_LINE_NUMBERS_RULE` (trusted constant) and optional `numberedDiff?: boolean` on `PromptParts`. When true, push the rule into `rules` after `PROJECT_CONTEXT_RULE`, so it appears in `messages[0]` and `assembly.system`. Suggested wording: "DIFF LINE NUMBERS — in the diff, every line that exists in the new file starts with its new-file line number, followed by the original diff line. Use exactly these numbers for start_line/end_line; never count lines from the @@ header yourself. Removed lines have no number and cannot be cited." | security, unit-testing | typescript-expert | C2, C3 | M `reviewer-core/test/prompt.test.ts` | R2 |
| 3 | reviewer-core | M `reviewer-core/src/review/run.ts` | Render with `renderNumberedDiff` in three places: the whole-diff trace assembly, the single-pass chunk text (`input.diff.raw`) and each map-reduce chunk (`sliceDiff(...)` output). Slice first, then render. Pass `numberedDiff: true` in `promptParts`. Grounding still runs on `input.diff` (unchanged). | security, unit-testing | typescript-expert | C1, C2, C3, C5, C9 | M `reviewer-core/test/run.test.ts` | R1–R4, R6 |
| 4 | docs | M `docs/agent-prompts/README.md` | System-message layout: add `<DIFF_LINE_NUMBERS_RULE>` before `<INJECTION_GUARD>` ("every review run: cite the gutter's new-side numbers"). User-message layout (`## Diff to review`): note the new-side line-number gutter. Grounding bullet: cite the gutter number. Dated note (2026-12-12): eval runs before and after the gutter change are not directly comparable (REC4). | — | — | C10 | — | R5, R7 |

### Skill rules per step
- **Step 1 · security (A10):** the renderer handles untrusted, possibly malformed diff text and must never throw. A
  malformed `@@` header, a missing header, or a hunk with too many or too few lines leaves those lines unchanged.
- **Step 1 · security (ReDoS):** only fixed, anchored regex literals; never build a `RegExp` from diff content.
- **Step 1 · security:** do not sanitize or keyword-filter diff content. The renderer only adds a prefix; containment
  stays with `wrapUntrusted` / `INJECTION_GUARD`.
- **Step 1 · unit-testing:** string fixtures, no fakes; pin exact output strings (the format is the contract); an
  `// Expected: …` comment directly above every `expect`; arrange → act → assert.
- **Step 2 · security:** the rule is a trusted constant, only in the system message, never inside an `<untrusted>`
  block, never built from untrusted input.
- **Step 2 · unit-testing:** assert presence/absence with `toContain` / `not.toContain` and index order (rule < guard);
  no whole-message snapshot.
- **Step 3 · security:** the numbered text still passes through `wrapUntrusted('diff', …)`; the test asserts the gutter
  lines appear after `<untrusted source="diff">`.
- **Step 3 · unit-testing:** `MockLLMProvider`, assert on `llm.calls[i].req.messages`; fresh fakes per test; one
  `// Expected:` comment per assertion; compute values in the act part.

### Tests (detail)
- **Step 1, new `reviewer-core/test/numbered-diff.test.ts`:**
  - (a) one file, `@@ -10,3 +10,4 @@` with context, `+`, context → width 2: `10 ` + context, `11 ` + `+…`, `12 ` +
    context; `diff --git` / `---` / `+++` / `@@` unchanged.
  - (b) a removed line gets a blank gutter (`'   -old'` at W=2) and does not advance the new-side number.
  - (c) `\ No newline at end of file` gets a blank gutter and no number; a trailing `""` after the counts are used up is
    unchanged.
  - (d) two files, headers below line 10 and at 100+ → widths 1 and 3.
  - (e) malformed input (`@@ garbage`, text with no headers) is returned unchanged and does not throw.
- **Step 2, extend `reviewer-core/test/prompt.test.ts`:**
  - (a) `numberedDiff: true` → system message contains `DIFF LINE NUMBERS` before the guard text; `assembly.system` too.
  - (b) without the flag → system and user messages equal those of `numberedDiff: false` and contain no
    `DIFF LINE NUMBERS` (C3).
- **Step 3, extend `reviewer-core/test/run.test.ts`:**
  - (a) single-pass with the default `MockGitClient` diff: the user message of `llm.calls[0]` contains
    `'11 +  stripeKey: "sk_live_xxx",'` and `'10    port: 3000,'` after `<untrusted source="diff">`; the system message
    contains `DIFF LINE NUMBERS`; `outcome.assembly.user` equals the sent user message; `outcome.grounding` stays
    `'1/2 passed'` (R4).
  - (b) map-reduce with `new MockGitClient({ diff: <two-file raw> }).diff()`: two `completeStructured` calls; each call's
    user message contains only its own file's `diff --git` line and gutter numbers; `outcome.assembly.user` contains
    the gutter for both files.
- **Server:** no new tests. Existing ones stay green without edits: `eval-executor.test.ts` (AC-30
  `toContain('line2 new')` still matches — the gutter is a prefix), `prompt-structured.test.ts`,
  `prompt-callers.test.ts`, `adapters.test.ts` (direct `assemblePrompt` callers without the flag, C3).

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS1 | implementer | 1–4 | `reviewer-core/src/review/numbered-diff.ts`, `reviewer-core/src/prompt.ts`, `reviewer-core/src/review/run.ts`, `reviewer-core/test/{numbered-diff,prompt,run}.test.ts`, `docs/agent-prompts/README.md` | SPEC-03 amendment gate (user) | 1 |
| Integration | main session | — | — | WS1 | last |

### Contract changes
- None. `UnifiedDiff`, `DiffHunk` and `PromptAssembly` are unchanged. `PromptParts` gains an optional field (additive).

### Migrations
- Needed: no.

### Verification (run in this order)
1. `cd reviewer-core && npm run typecheck && npm test`
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'`
3. `cd server && pnpm exec vitest run .it.test` (Docker)
4. `git status --porcelain -- server client mcp specs reviewer-core/src/grounding.ts reviewer-core/src/review/reduce.ts reviewer-core/src/index.ts`
   shows no entries caused by this change; `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing.
5. Optional, manual, paid, by the user: re-run the SPEC-03 eval for General Reviewer and API Contract Reviewer on the
   `report.ts` cases. Expect findings at the real lines (e.g. 36–37) and `must_find` hits. Evidence, not a gate.

### Acceptance criteria (definition of done)
- AC1 `renderNumberedDiff` prefixes every `+` and context hunk line with its new-side number, right-aligned to the
  per-file width, and gives removed lines a blank gutter — `numbered-diff.test.ts` (a), (b), (d).
- AC2 `\ No newline…` lines, lines after the header counts are used up, and malformed input are not numbered / left
  unchanged; the renderer never throws — `numbered-diff.test.ts` (c), (e).
- AC3 With `numberedDiff: true`, `DIFF_LINE_NUMBERS_RULE` is in the system message and `assembly.system`, before the
  injection guard — `prompt.test.ts` (a).
- AC4 Without the flag, `assemblePrompt` output is unchanged — `prompt.test.ts` (b) + server prompt tests (Verification 2).
- AC5 Single-pass: the model receives the numbered diff inside `<untrusted source="diff">`, the rule is in the system
  message, `outcome.assembly.user` equals the sent user message — `run.test.ts` (a).
- AC6 Map-reduce: each chunk call carries only its own file, numbered; the trace assembly is numbered — `run.test.ts` (b).
- AC7 Grounding unchanged: the single-pass test still reports `'1/2 passed'` and keeps the line-11 finding — `run.test.ts` (a).
- AC8 No files changed under `server/`, `client/`, `mcp/`, the grounding/reduce/index files, or the vendor contracts —
  Verification 4.
- AC9 `docs/agent-prompts/README.md` documents the rule, the gutter, the citation note and the eval comparability note
  — `grep -n "DIFF_LINE_NUMBERS_RULE\|gutter" docs/agent-prompts/README.md`.
- AC10 Server typecheck and unit tests pass, including `eval-executor.test.ts` — Verification 2.
- AC11 `specs/` untouched by the implementer; the SPEC-03 amendment is left to the user — `git status --porcelain -- specs`.

### Out of scope
- The SPEC-03 Non-goal amendment (user via spec-creator).
- Architecture and security review (separate agents); `/pr-self-review`, commit, push (user).
- REC5: the diff-parser `\` / `""` cursor fix (follow-up).
- A `unit-testing` row in `routing.md` (main session, `.claude/**`).
- Updating the four agent prompt `.md` files or pushing prompts to the DB.

### Risks / open questions
- Gutter vs grounding mismatch after `\ No newline` or a blank context line stored as `""`: the gutter (correct) and
  `diff-parser.ts` `newLineNumbers` can differ by one. Grounding only checks intersection, so the effect is minimal.
  REC5 is the fix.
- A patch that stripped the leading space of blank context lines would make the gutter undercount after that line.
  GitHub and `git diff` keep the space, so the risk is low.
- Token cost ≈ 1–2 tokens per hunk line (≈ 400–800 at the 400-line threshold). `selectMode` measures
  `additions + deletions`, so mode selection does not shift.
- Eval trend comparability: runs before and after differ in engine input, but the config snapshot does not show it
  (documented only, REC4).
- Real recall improvement is not proven by deterministic tests; needs Verification 5 (paid, manual).

### Candidate insights (for the caller to record via engineering-insights)
- Both production engine paths (`reviews/run-executor.ts`, `eval/executor.ts`) call `reviewPullRequest`;
  `assemblePrompt` has no production direct callers, so prompt-format changes belong in `run.ts` behind an opt-in
  `PromptParts` flag to keep direct-caller tests byte-identical. Target: `reviewer-core/INSIGHTS.md`.
- `parseUnifiedDiff` treats `\ No newline at end of file` and empty lines inside a hunk as context and advances the
  new-side cursor, so `newLineNumbers` can be off by one after them. Target: `server/INSIGHTS.md` (verify with a test
  first, otherwise Open Questions).
