# Development Plan: Eval UI design parity (SPEC-03 client restyle)

> Written by the `implementation-planner` subagent (2026-12-12). The user answered the requirements review on
> 2026-12-12: Q1, Q3–Q6 defaults; Q2 keep the spec term "Grounding"; REC1–REC6 accepted; single-agent.
> Status: **approved by the user on 2026-12-12**.

## Implementation Plan — Eval UI design parity
**Goal:** Restyle the shipped SPEC-03 eval screens (Eval Dashboard, agent eval page, Compare dialog, agent editor Evals
tab, case editor) so they match mockups 02–06. Client-only; every SPEC-03 UI acceptance criterion keeps holding; the
spec's non-goals stay out.
**Requirements source:** user brief + `specs/SPEC-03-eval-pipeline.md` · **Plan file:** `specs/plans/eval-ui-design-parity.md`
**Execution mode:** single-agent · **Modules touched:** client

Mockup map (file names differ from content): Dashboard = `02`, agent eval page = `03`, Compare = `04`, Evals tab = `05`,
case editor = `06`. `01` (FindingCard) is out of scope.

### Requirements
- R1 Eval Dashboard matches mockup 02: an AGENTS section of full-width agent rows (icon, name, model chip, "Last run vN ·
  time · k/N pass", sparkline, coloured RECALL/PREC/GROUND. columns, chevron) and a recent-runs table with inline metric
  bars + %.
- R2 Agent eval page matches mockup 03: back link, title + model chip + subtitle, Run eval top right, amber regression
  banner, 3 metric cards (sparkline, coloured value, signed delta), trend card with legend, history table (checkbox,
  time, version, bar columns, PASS, COST) with "n selected" + Compare.
- R3 Compare dialog matches mockup 04: "Compare runs · vA → vB" + subtitle, 4 tiles "old → new ▲ +Npt", system prompt
  diff with old/new legend and green/red line highlight.
- R4 Evals tab matches mockup 05: EVAL METRICS label + "View full dashboard →", 4 metric cards (incl. cases passed k/N),
  "Eval cases" + "k / n passing" badge, Run all evals + New eval case, case rows with status icon, mono name, "expected
  N finding(s), got M", severity · category chip, edit/delete icons.
- R5 Case editor matches mockup 06: two-column modal; left Name + Input tabs (Diff | PR meta) with coloured diff; right
  "Expected output" JSON + valid-JSON badge and a "Last run …" footer; Cancel / Save at the bottom.
- R6 Client-only. SPEC-03 non-goals stay excluded (Promote, Run all agents, per-case Run, Run on save, 30 days, Files
  tab, Finding skeleton, agent dropdown). Cost uses the shared formatter.
- R7 Still hold: AC-12, 13, 14, 17, 18, 19, 24, 25, 26, 34, 36, 37, 57, 58, 59, 60, 61, 62, 64, 65, 66, 67, 68, 69, 74,
  75, 76, 77, 78, NFR-5, NFR-6.

### Decisions taken
- Q1 delta format → "▲ +4pt" / "▼ −2pt" / "– 0pt" everywhere (Compare tiles too). Glyph `aria-hidden`; the signed text
  from `deltaPt` is the label (NFR-6). " vs previous run" moves to the delta's `title`.
- Q2 metric name → keep the spec terms "Grounding pass rate" (cards, legend, banner) and "Ground." in narrow columns.
  "Citation" is not used.
- Q3 AC-62/AC-75 fields missing in mockups → a muted second line ("done · gpt-4.1 · dataset v3" in history; status word
  under the time in the dashboard's recent runs).
- Q4a dashboard sparkline → derived from `recent_runs` (done runs of that agent, recall not null, oldest → newest),
  hidden with fewer than 2 points. Q4b per-case duration → omitted (no server/contract/migration change).
- Q5 Notes → textarea under Expected output in the right column, above the Last-run footer.
- Q6 mockup 01 → out of scope.
- REC1 one shared eval metric card (reshape `components/eval/MetricTile`). REC2 shared `MetricBar` cell in
  `components/eval/`. REC3 per-case "expected N, got M" and cost from `useEvalRun(latestDone.id)`. REC4 data-driven
  trend y-range `yMin = max(0, floor((min − 0.05)·10)/10)`, `yMax = 1`; trend points with any null metric are left out
  (kit `LineChart` draws null as 0). REC5 the version cell opens `?run=` instead of an "Open" button. REC6 no e2e.
- Planner defaults: run time keeps `formatRunTime` (`toLocaleString`) in `mono`; metric values keep "82%" as one text
  node; dashboard and history tables keep a `<thead>`; the case row shows the result word visibly in its second line.

### Constraints
- C1 Client only: no change under `server/`, either `vendor/shared` copy, or migrations.
- C2 `client/src/vendor/**` read-only; kit gaps handled in app code.
- C3 Data only through existing hooks in `src/lib/hooks/eval.ts` → `api.ts`; no new endpoint, no `fetch` in components.
- C4 Every user-visible string from `client/messages/en/eval.json` (namespace `eval`). Contract enum values render raw.
- C5 Every case status, run status and metric change has a text label or sign besides colour; icons `aria-hidden` next
  to a word or signed text (NFR-6).
- C6 Untrusted text (diffs, PR title/body, expectations, finding text, system prompts) renders as React text children;
  no `dangerouslySetInnerHTML`; never split a diff line's text across elements (AC-24).
- C7 No non-goal controls or strings.
- C8 Costs via `formatCost` (`$0.2300`).
- C9 Every kit `Modal` touched here (Compare, case editor) is rendered via `createPortal(…, document.body)` behind a
  `typeof document === "undefined"` guard (pattern: `EvalCaseFromFindingDialog.tsx`).
- C10 Background tokens `--bg-primary` / `--bg-surface` / `--bg-hover` / `--bg-elevated` only, never `var(--bg)`.
  Colours: recall `--accent`, precision `--ok`, grounding `--warn`; diff `--code-add`/`--code-add-text`/`--code-del`/
  `--code-del-text`; banner `--warn`/`--warn-bg`.
- C11 Kit `Textarea` gets its accessible name from a `<div role="group" aria-label=…>` wrapper.
- C12 Only existing `IconName`s: `Edit`, `Trash`, `Check`, `Plus`, `ChevronLeft`, `ChevronRight`, `Cpu`, `Gauge`,
  `TrendingUp`, `History`, `GitBranch`, `FileText`, `AlertTriangle`, `CheckCircle`, `XCircle`, `Dot`, `FlaskConical`,
  `Play`.
- C13 Icon-only actions use kit `Button` (spreads `...rest`: `aria-label`/`title`/`disabled`), not `IconBtn` (no
  `disabled`).
- C14 Kit `MetricCard` (delta prints `Math.abs(delta).toFixed(2)`) and kit `LineChart` (no legend) are not used for the
  delta or legend. `Sparkline` only with ≥ 2 points (divides by `data.length − 1`).
- C15 Tests use `fireEvent` + `vi.mock` of `@/lib/hooks/*`; no MSW, no userEvent.
- C16 A `vi.mock("@/lib/hooks/eval", …)` factory must export every hook the component calls (new `useEvalRun` /
  `useAgentEvalRuns` callers need them in every factory that renders them: `EvalsTab.test.tsx`,
  `app/agents/[id]/page.test.tsx`, `EvalCaseEditor.test.tsx`).
- C17 Filter vitest by file-name substring, not by a path with `[id]`.
- C18 Component in its own folder with its test; promote to `src/components/eval/` only with a second route consumer; no
  new barrel `index.ts`.
- C19 Case editor stays URL-driven (`?case=<id|new>`); `VALID_TABS` and `TABS` unchanged.

### Reuse
- `client/src/lib/eval.ts` — `formatPct`, `deltaPt`, `latestDone`, `previousDone`, `metricDrops`.
- `client/src/lib/line-diff.ts` — `lineDiff` for the Compare prompt diff.
- `client/src/lib/hooks/eval.ts` — `useAgentEvalRuns`, `useEvalRun` (key `["eval","run",id]`, shared by tab and editor).
- `client/src/components/eval/fixtures.ts` — `makeRun`, `makeCase`, `makeResult`, `makeRunRecord`.
- `client/src/vendor/ui` — `Sparkline`, `ProgressBar`, `SectionLabel`, `Tabs`, `Badge`, `Button`, `Modal`, `Skeleton`,
  `ErrorState`, `EmptyState` (read-only).
- `client/src/components/eval/MetricTile/` — reshape rather than add a parallel card (REC1).

### Steps
| # | Area | Files | Change | Skills | Constraints | Tests | Covers |
|---|---|---|---|---|---|---|---|
| 1 | lib helpers | M `client/src/lib/eval.ts`, M `client/src/lib/eval.test.ts` | Pure helpers: `sortNewestFirst(runs)` (by `started_at` desc); `deltaDir(newer, older): "up"\|"down"\|"flat"\|null` (same rounding as `deltaPt`); `doneRecallSeries(runs, agentId): number[]` (done, recall ≠ null, oldest → newest); `completeTrend(trend)` (points whose 3 metrics are all non-null); `trendYMin(points)` (REC4; empty → 0.6); `passingCount(cases)` (`last_result === "passed"`); `caseRunResult(run, caseId)` → `{status, expected, got, cost_usd} \| null` (expected = `must_find` count in `result.expectations`, got = `result.findings.length`); `headlineExpectation(c)` → first `must_find` with `severity` → `{severity, category}` or null | frontend-ui-architecture, unit-testing | C1, C3, C6 | one happy + one edge per helper (deltaDir up/down/flat/null; series skips other agents and non-done runs; yMin 0.78→0.7 and 0.2→0.1, empty → 0.6; caseRunResult missing case → null; headline none → null) | R1, R2, R4, R5 |
| 2 | shared eval UI | M `client/src/components/eval/MetricTile/{MetricTile,MetricTile.test}.tsx`, C `client/src/components/eval/MetricBar/{MetricBar,MetricBar.test}.tsx`, C `client/src/components/eval/metric-meta.ts`, M `client/src/components/eval/RunEvalControl/RunEvalControl.tsx`, M `client/messages/en/eval.json` | **MetricTile** props `{label, value, color?, delta?: {text, dir} \| null, deltaTitle?, trend?, from?}`: card `--bg-elevated`, border, radius 9, padding 18; uppercase muted label (12px, 0.07em); `Sparkline` top right only when `trend.length ≥ 2`; optional `from` muted + "→" (`aria-hidden`); value 30px/700 in `color`; delta = glyph ▲/▼/– (`aria-hidden`) + signed text, coloured `--ok`/`--crit`/`--text-muted`, `title={deltaTitle}`. **MetricBar** `{value: number \| null, color}`: grid `1fr 40px`, `ProgressBar value={v*100} height={6}` + `formatPct`; null → empty track + "—". **metric-meta.ts**: `EVAL_METRICS = [{field:"recall", key:"recall", color:"var(--accent)"}, {field:"precision", key:"precision", color:"var(--ok)"}, {field:"grounding_pass_rate", key:"grounding", color:"var(--warn)"}] as const`. **RunEvalControl**: optional `kind?: "primary" \| "secondary"` (default primary). i18n: `metricsShort.{recall,precision,grounding}` = "Recall"/"Prec."/"Ground." | frontend-ui-architecture, react-best-practices, react-testing-library | C4, C5, C10, C13, C14, C18 | `MetricTile.test.tsx` rewrite: label + "82%" + "+4pt" visible, glyph `aria-hidden`; no delta → no "pt"; sparkline svg with 2 points, absent with 1. `MetricBar.test.tsx`: 0.82 → "82%"; null → "—". `RunEvalControl.test.tsx` unchanged | R2–R4, R7 |
| 3 | Eval Dashboard | M `client/src/app/eval/_components/EvalDashboard/{EvalDashboard,AgentCard,RecentRunsTable}.tsx`, `styles.ts`, `EvalDashboard.test.tsx`, M `eval.json` | Header: h1 + subtitle (`dashboard.subtitle`); `SectionLabel icon="Cpu"` "Agents"; single-column list. **AgentCard** (whole row is the `Link`, href unchanged): 36px icon tile (`Cpu`, `--accent-bg`); name 15/700 + mono model Badge; muted line `dashboard.cardLine` "Last run v{version} · {when} · {passed}/{total} pass" plus " · {status}" when status ≠ done, plus `RunProgress` when running (AC-37); `Sparkline` of `doneRecallSeries(recentRuns, agentId)` (w 90, h 28, `--accent`, hidden < 2 points); 3 columns from `EVAL_METRICS` with uppercase `metricsShort` label and 22px/700 coloured `formatPct`; `ChevronRight`. `EvalDashboard` passes `data.recent_runs` to each card. **RecentRunsTable**: bordered card (`--bg-elevated`, radius 9); `SectionLabel icon="History"` "Recent eval runs · all agents"; columns agent (600) · time (mono, status word muted under it) · `v{n}` (accent mono) · 3 × `MetricBar` · passed (600). Drop the separate status column; keep `<thead>` | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | C3–C5, C7, C10, C14, C18 | update AC-74 (model, "Last run v", "k/N pass", 3 % values); sparkline svg with 2 done runs of the agent in `recent_runs`, none with 1; AC-75 ≤ 20 rows and contain the status word; AC-37, 77, 78 unchanged | R1, R6, R7 |
| 4 | agent eval page | M `client/src/app/eval/agents/[id]/_components/AgentEvalView/{AgentEvalView,MetricCards,TrendChart,RegressionBanner,RunHistoryTable}.tsx`, `styles.ts`, `AgentEvalView.test.tsx`, M `eval.json` | **Header**: `Link` "All agents" with `ChevronLeft` above; row = h1 `{name}` + mono model Badge (`latest?.model ?? agent.data?.model`) left, `RunEvalControl` right; subtitle `agentEval.subtitle` "Regression harness · {runs} runs on the {cases}-case set" (hidden with no runs). Sort with `sortNewestFirst`. **RegressionBanner** `{drops, version}`: `--warn` border/bg, `AlertTriangle`, one line per drop: `<strong>` `agentEval.dropHead` "{metric} dipped {pts}pt" + `agentEval.dropTail` "on v{version}"; keep `role="alert"`; remove `agentEval.regression`. **MetricCards**: `MetricTile` per `EVAL_METRICS` with colour, `trend` = that metric over `completeTrend(trend)`, `delta = {text: deltaPt, dir: deltaDir}` vs previous done, `deltaTitle` = `agentEval.vsPrevious`. **TrendChart**: card with `SectionLabel icon="TrendingUp"` + right-side legend (swatch + full metric name); `LineChart` with `yMin={trendYMin(points)}`, `yMax={1}`, `h={220}`, series from `completeTrend`. **RunHistoryTable**: header = `SectionLabel icon="History"` "Recent runs" + `agentEval.selected` "{count} selected" (when > 0) + `Button kind="primary" icon="GitBranch"` Compare (AC-65 unchanged); card-wrapped table: checkbox · run time (mono, muted second line `agentEval.runMeta` "{status} · {model} · dataset v{dataset}" plus "k/N scored" for partial) · version = tertiary `Button` "v{n}" in accent, `aria-label` `agentEval.openRun` "Open run v{version}", `onClick={() => onOpen(id)}` · 3 × `MetricBar` · passed (600) · cost (`formatCost`). Remove the Open column and the separate status/model/dataset columns | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | C3–C5, C7, C8, C10, C14 | "+4pt" with `title` "+4pt vs previous run"; banner "Precision dipped 2pt" and "on v2"; "newest first" keeps model/"v2"/"v3" via the meta line; "2 selected" after two clicks; clicking the version button calls `onRun("r2")`; "—", "3/5 scored", AC-59 and heading tests unchanged | R2, R6, R7 |
| 5 | Compare dialog | M `…/AgentEvalView/{CompareDialog.tsx,helpers.ts,styles.ts,CompareDialog.test.tsx}`, M `eval.json` | Portal-wrapped `Modal width={900}`. Title `compare.title` "Compare runs · v{from} → v{to}"; subtitle `compare.subtitle` "Old prompt vs new — metric deltas and prompt diff on the {cases}-case set". **Tiles**: 4 × `MetricTile` in a 4-col grid, each in `<div role="group" aria-label={label}>`: recall/precision/grounding with `from=formatPct(older)`, `value=formatPct(newer)`, metric colour, delta `deltaPt`/`deltaDir`; cost with `from=formatCost(older)`, `value=formatCost(newer)`, delta text from new pure `costDelta(older, newer)` in `helpers.ts` ("+$0.0500" / "−$…" / "—"), `dir: "flat"` (neutral). **Meta**: keep compact rows Model / Prompt version / Dataset version under the tiles (AC-68). **Diff**: `SectionLabel icon="FileText"` "System prompt diff" + legend `compare.legendOld` "v{version} (old)" (`--code-del`) / `compare.legendNew` "v{version} (new)" (`--code-add`); each line a full-width row with bg/text colour by kind; keep the marker `<span aria-label>` followed by the text `<span>`. Footer: Close only | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, security | C5–C10, C14 | `within(getByRole("group",{name:"Recall"}))` has "70%", "80%", "+10pt"; cost group "+$0.0500"; unknown cost → "—"; title contains "v1 → v2"; model/prompt/dataset, ± marker and `<img>`-as-text tests unchanged | R3, R6, R7 |
| 6 | Evals tab | M `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/{EvalsTab,CaseRow}.tsx`, `helpers.ts`, `styles.ts`, `EvalsTab.test.tsx`, M `client/src/app/agents/[id]/page.test.tsx`, M `eval.json` | **Metrics**: `SectionLabel icon="Gauge" right={Link}` ("Eval metrics"; link mono muted "View full dashboard →"). 4-col grid of `MetricTile`: 3 metrics with colour + delta vs `previousDone(sortNewestFirst(runs), latest)`, 4th `evalsTab.casesPassedLabel` "Cases passed" value "{passed}/{total}". **Cases header**: h2 "Eval cases" + `Badge color="var(--ok)"` `evalsTab.passing` "{passed} / {total} passing"; right: `RunEvalControl kind="secondary"` + `Button kind="primary" icon="Plus"` New eval case. Fetch `useEvalRun(latest?.id)` and pass `caseRunResult(run, c.id)` to each row. **CaseRow** (≤ 200 lines): status icon by `last_result` (`CheckCircle` `--ok`, `XCircle` `--crit`, `AlertTriangle` `--warn`, `Dot` muted; `aria-hidden`); name mono 14/600; muted second line = result word, plus " · " + `evalsTab.expectedGot` "expected {expected, plural, one {# finding} other {# findings}}, got {got}" when known; right: kind Badges + status Badge (AC-18) + headline chip "{severity} · {category}" (only when `headlineExpectation` exists) + Confirm on drafts (AC-17) + icon-only `Button kind="tertiary" size="sm"` `Edit` / `Trash` with `aria-label`/`title` "Edit {name}" / "Delete {name}", `disabled={busy}` on delete. Delete-confirm modal unchanged | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | C3–C5, C7, C10, C12, C13, C16 | add `useEvalRun` to the mock; "Cases passed" + "3/4"; "1 / 2 passing"; row "expected 1 finding, got 1"; "+4pt" with two done runs; AC-61 word test unchanged; Edit/Delete/Confirm by `/Edit/`, `/Delete/`. `page.test.tsx`: add `useEvalRun` to the mock | R4, R6, R7 |
| 7 | case editor modal | M `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx`, M `…/EvalCaseEditor/EvalCaseEditor.tsx`, C `…/EvalCaseEditor/{CaseForm,DiffView,LastRunFooter}.tsx`, M `…/EvalCaseEditor/{helpers.ts,styles.ts,EvalCaseEditor.test.tsx}`, C `…/EvalCaseEditor/helpers.test.ts` (if absent), M `client/src/app/agents/[id]/page.test.tsx`, M `eval.json` | **AgentEditor**: evals tab renders `<EvalsTab/>` and, when `caseId` is set, `<EvalCaseEditor agentId agentName caseId onClose/>` over it. **EvalCaseEditor**: portal `Modal width={1100}`, title (`caseEditor.editTitle` / `newTitle`), subtitle `caseEditor.subtitle` "{agent} · simulate a PR and assert the expected output"; Skeleton / ErrorState + Retry inside the modal; remove "← Back". **CaseForm**: 2-col grid (left column right border). Left: Name (`*` `aria-hidden`, `TextInput aria-label`); "Input"; kit `Tabs` `diff` / `prMeta` ("Diff", "PR meta") in local state; Diff tab = existing → `DiffView` / new → mono `Textarea` in `role="group" aria-label="Diff"` + diff error; PR meta tab = PR title + body. Right: "Expected output" + Badge "valid JSON"/"invalid JSON" (ok/crit); mono `Textarea rows={16}` in `role="group" aria-label="Expected output"`; schema `role="alert"`; server error alert; Notes in `role="group"`; `LastRunFooter` for existing cases. A save error targeting the diff switches to the Diff tab (in the save handler, not an effect). Footer: `Button kind="ghost"` Cancel → `onClose`, `Button kind="primary" icon="Check"` Save (same disabled rule). **DiffView**: per line a `<div>` styled by pure `diffLineKind(line)` (`---`/`+++` muted, `@@` accent, `+` `--code-add`, `-` `--code-del`, else plain); the full line is one text node. **LastRunFooter** from `caseRunResult(useEvalRun(latestDone(sortNewestFirst(useAgentEvalRuns(agentId).data?.runs))?.id).data, caseId)`: passed → `--ok-bg` + `CheckCircle` + "Last run passed"; failed → `--crit-bg` + "Last run failed"; error → "Last run errored"; null → muted "Never run"; tail " · expected …, got M · {formatCost(cost)}" | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, security | C3–C12, C16, C19 | add `useAgentEvalRuns`, `useEvalRun` to the mock; group `"Expectations (JSON)"` → `"Expected output"`; PR title/body test clicks "PR meta" first; `getByText("+<b>bold</b>")` passes and `document.querySelector("b")` is null; editor renders in `getByRole("dialog")`; footer "Last run passed" + "expected 1 finding, got 1"; Cancel calls `onClose`; AC-14 / AC-22 / 422 tests unchanged. `page.test.tsx`: `?case=new` → "New eval case" inside `dialog` and "Eval cases" still rendered. `diffLineKind` unit test | R5, R6, R7 |

### Skill rules per step (summary)
- Pure helpers in `lib/eval.ts` (no React/fetch/globals); `// Expected: …` above every `expect`; no `Date.now()` in tests;
  fresh fixtures per test; no snapshots.
- `MetricBar` / `metric-meta.ts` promoted to `src/components/eval/` (two route consumers), props only, no domain hooks.
- Derive series/deltas/drops/y-range from `lib/eval` during render; never store in state; `key` = ids; no `useEffect`
  for derived values; Compare selection local state in `RunHistoryTable`.
- `"use client"` only on interactive leaves; routes unchanged; `?run=` and `?case=` stay URL state; portals only on the
  client with the `typeof document` guard.
- `lineDiff` stays in `useMemo`; `costDelta` pure helper in the folder's `helpers.ts`.
- `CaseRow`, `CaseForm`, `DiffView`, `LastRunFooter` ≤ 200 lines each; drafts initialised once (`key={caseId}` on
  `CaseForm`), never re-synced by an effect.
- Tests: role/text queries, `fireEvent`, `within(getByRole("group",{name}))` for kit `Textarea`; tabs via
  `getByRole("button",{name:"PR meta"})`; pass `messages={{ eval: evalMessages }}`.

### Execution
| Stream | Agent | Steps | Owns files | Depends on | Wave |
|---|---|---|---|---|---|
| WS1 | implementer | 1–7 in order | every file in the Steps table | — | 1 |
| Integration | main session | — | — | WS1 | last |

### Contract changes
- None. Migrations: none.

### Verification (run in this order)
1. `cd client && pnpm exec vitest run eval.test`
2. `cd client && pnpm exec vitest run MetricTile MetricBar RunEvalControl EvalDashboard AgentEvalView CompareDialog RunDetail EvalsTab EvalCaseEditor page.test`
3. `cd client && pnpm typecheck && pnpm test` (stale `.next/types` → `client/CLAUDE.md` Gotchas)
4. `cd client && pnpm exec vitest run Eval MetricTile MetricBar CompareDialog page.test 2>&1 | grep MISSING_MESSAGE` — prints nothing (NFR-5)
5. `git diff --stat -- client/src/vendor server` — empty (C1, C2)
6. `rg -n "var\(--bg\)|dangerouslySetInnerHTML" client/src/app/eval client/src/components/eval "client/src/app/agents/[id]/_components/AgentEditor"` — empty (C6, C10)
7. `rg -n -i "promote|run all agents|run on save|finding skeleton|30 days" client/messages/en/eval.json client/src/app/eval client/src/components/eval "client/src/app/agents/[id]/_components/AgentEditor/_components"` — empty (C7)
8. Manual, by the user on the running app: compare `/eval`, `/eval/agents/<id>` (+ Compare) and `/agents/<id>?tab=evals` (+ `&case=<id>`) with mockups 02–06.

### Acceptance criteria (definition of done)
- AC1 Dashboard agent rows show model chip, "Last run v{n} · … · k/N pass" and three coloured % values; sparkline with ≥ 2
  done runs of the agent in `recent_runs`, none with 1 — `EvalDashboard.test.tsx`.
- AC2 Recent-runs rows contain three metric bars with % text, the status word and passed/total, ≤ 20 rows —
  `EvalDashboard.test.tsx`.
- AC3 Agent eval metric cards show "+4pt" with a glyph and `title` "+4pt vs previous run"; banner "Precision dipped 2pt …
  on v2" with `role="alert"` — `AgentEvalView.test.tsx`.
- AC4 History row carries model, prompt `v{n}`, dataset `v{n}`, status, 3 % values, passed/total, cost ("—" unknown);
  version button opens `?run=`; "{n} selected"; Compare only with 2 selected — `AgentEvalView.test.tsx`.
- AC5 Compare: "v1 → v2" in the title, four tile groups (Recall "70%" "80%" "+10pt"; Cost "+$0.0500", "—" unknown),
  model/prompt/dataset rows, ± markers, `<img>` as text — `CompareDialog.test.tsx`.
- AC6 Evals tab: 4 cards incl. "Cases passed" "3/4", "+4pt" delta, "1 / 2 passing", per row result word + "expected 1
  finding, got 1", kind and status badges, Edit/Delete/Confirm by name — `EvalsTab.test.tsx`.
- AC7 Case editor in a `dialog` over the Evals tab; PR meta tab shows title/body; "+<b>bold</b>" as text with no `<b>`;
  "valid JSON"/"invalid JSON" with Save disabled while invalid; footer "Last run passed" + "expected 1 finding, got 1";
  Cancel closes; 422 messages next to diff or JSON — `EvalCaseEditor.test.tsx`, `page.test.tsx`.
- AC8 Lib helpers behave as specified — `eval.test.ts`, `EvalCaseEditor/helpers.test.ts`.
- AC9 No non-goal control or string — Verification 7.
- AC10 No vendor or server change; no `var(--bg)` or `dangerouslySetInnerHTML` — Verification 5–6.
- AC11 No `MISSING_MESSAGE`; client typecheck and full `pnpm test` pass — Verification 3–4.

### Out of scope
- Spec changes (e.g. recording Q1–Q5 as SPEC-03 decisions); architecture/security review; `/pr-self-review`, commit,
  push, `./scripts/dev.sh`.
- Mockup 01 restyle, `RunDetail` restyle (no mockup), `RunEvalControl` confirm modal portal.
- A `routing.md` row for `unit-testing`.

### Risks / open questions
- R-1 Dashboard sparkline uses at most 20 workspace-wide runs, so an agent with older runs shows none (accepted, Q4a).
- R-2 `completeTrend` drops runs with a null metric from the chart and card sparklines; the history still shows "—".
- R-3 Dashboard card metrics come from `last_run`, which can be running or failed → "—" next to the status word (current
  behaviour, AC-74).
- R-4 Tab, editor and delete-confirm modal share the `useAgentEvalRuns` cache key; polling must not reset editor drafts
  (`CaseForm` initialised once via `key={caseId}`).
- R-5 Kit `Modal` has no Escape handling or focus trap (unchanged).
- R-6 Keep test fixture names distinct so "Delete {name}" doesn't collide with the confirm button.

### Candidate insights
- `specs/designs/eval-pipeline/` file names don't match content (`01-…run-comparison.png` is the PR FindingCard; Compare
  is `04`). Map screens by image. → `/INSIGHTS.md`
- Kit `MetricCard` can't show a pt delta or coloured value; `Sparkline` with one point divides by zero; `IconBtn` has no
  `disabled`. → `client/INSIGHTS.md` (verify after implementation)
