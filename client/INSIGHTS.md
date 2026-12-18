# Insights — client

Non-obvious lessons for this module. Append-only, newest first inside each section.
Written via the `engineering-insights` skill — see `.claude/skills/engineering-insights/SKILL.md`.

## What Works
<!-- Approaches and solutions that worked here, verified in a session. -->

## What Doesn't Work
<!-- Dead ends and antipatterns: what was tried, why it failed, what to do instead. -->

### 2026-11-26 · A `draggable` list row swallows clicks on small controls inside it
**What:** In the agent Skills tab the whole `<li draggable>` was the drag source. A click on the 16px `Checkbox` with a few pixels of mouse movement started an HTML5 drag instead, so the checkbox "sometimes" didn't toggle. jsdom tests can't reproduce it, because `fireEvent.click` never drags. The fix: only the grip `<span draggable>` is the drag source, the `<li>` stays the drop target, and the skill name is passed as the `Checkbox` `label` for a larger hit area. **Why it matters:** For any drag-to-reorder list with controls in its rows, put `draggable` on a handle, never on the row. **Where:** `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/SkillsTab.tsx`

### 2026-11-26 · RTL `rerender(ui)` drops providers that were wrapped inline as JSX
**What:** If a helper renders `<NextIntlClientProvider><X/></NextIntlClientProvider>` and the test calls `rerender(<X/>)`, the tree is remounted without the providers and fails with "NextIntlClientProvider context not found". Pass the providers as `render(ui, { wrapper })` instead, as `renderWithIntl` in `src/test/skills-fixtures.tsx` does. **Why it matters:** Use `wrapper` in any test that rerenders. **Where:** `client/src/test/skills-fixtures.tsx`

### 2026-11-21 · "Close on scroll" for a fixed popover also closes it when the popover itself scrolls
Supersedes: 2026-11-21 · `position: absolute` popovers get clipped in the PR table and run accordion
**What:** `window.addEventListener("scroll", close, true)` (capture) also catches scroll events from inside the popover. Wheel scrolling that reaches the card's edge, or a card with nothing to scroll, chains to the page, so the page scrolls instead and the card closes. Fix: ignore scroll events whose `target` is inside the card (`cardRef.contains`). Add a native `wheel` listener with `{ passive: false }` that calls `preventDefault()` at the top or bottom edge; React's `onWheel` is passive and can't. Also set `overscrollBehavior: "contain"` for touch. **Why it matters:** Any portalled popover with its own scroll needs all three, or it is unusable with a mouse wheel. **Where:** `client/src/components/findings-summary/FindingsHoverCard.tsx` (`FindingsHoverCard`)

### 2026-11-21 · `position: absolute` popovers get clipped in the PR table and run accordion
**What:** An absolutely positioned hover card inside a PR row was cut off at the table edge. The PR list `tableCard` (`pulls/styles.ts`) and `ReviewRunAccordion`'s root both set `overflow: hidden` to keep their rounded corners. The fix is to portal the card to `document.body` with `position: fixed`, place it from the trigger's `getBoundingClientRect()` (flipping above when there's no room below), close it on scroll and resize, and add a ~120ms close delay so the pointer can cross the gap. **Why it matters:** Any new tooltip, popover, or dropdown in these containers will hit the same clipping. Don't remove `overflow: hidden` from the containers; reuse the portal pattern instead. **Where:** `client/src/components/findings-summary/FindingsHoverCard.tsx` (`FindingsHoverCard`)

## Codebase Patterns
<!-- Conventions and architectural decisions the code alone does not make obvious. -->

### 2026-12-18 · Pages outside `/repos/:id` get the "active repo" from `dd-repo`, not from the PR they show
**What:** `RepoProvider` takes the repo from the `/repos/<id>` path segment, else from `localStorage['dd-repo']`, else from the first repo. Visiting `/repos/B/...` does NOT store B. So `/multi-agent?pr=<B's PR>` opened while `dd-repo`=A listed A's PRs (PR not preselected), and FindingCard links on `/multi-agent/[id]` pointed at repo A. `PrMeta`/`PrDetail` carry no repo id. The fix (SPEC-04 plan Amendment 1): `MultiRunDetail.repo_id`, and links carry `?repo=`, which `ConfigureRun` applies via `setRepoId`. Side effect: while `?repo=` stays in the URL, switching repo in the sidebar is reverted. Also: `@devdigest/ui` `Dropdown` calls `onClose()` on every item click (`vendor/ui/kit/Dropdown.tsx`), so a multi-select menu needs its own popover (`RunReviewDropdown`). `components/run-trace` and `components/finding-card` are shared but domain-aware (they call `lib/hooks`). **Why it matters:** Any route not under `/repos/:id` that shows repo-owned data must carry the repo id itself; never trust `useActiveRepo()` there. **Where:** `client/src/lib/repo-context.tsx`, `client/src/app/multi-agent/**`

### 2026-12-18 · `@devdigest/ui` `Checkbox`: the role=checkbox `<button>` has no text; the card text lives in its wrapping `<label>`
**What:** `Checkbox` renders `<label><button role="checkbox" aria-checked/>{label}</label>`. `getByRole("checkbox", { name: /Security/ })` finds the button (the name comes from the label), but `toHaveTextContent` on that button is empty. Assert text on `getByRole("checkbox", …).closest("label")`; assert state with `aria-checked`. A rich `label` (name + description + estimate) works, but it must be spans, not block elements. **Why it matters:** Tests of checkbox cards (`RunReviewDropdown`, `ConfigureRun`) fail with an empty "Received" text until you go to the label. **Where:** `client/src/vendor/ui/kit/Checkbox.tsx`, `client/src/app/multi-agent/_components/ConfigureRun/ConfigureRun.test.tsx`

### 2026-12-05 · Shared `formatTokens`/`formatCost` don't match the design mockups' format
**What:** `formatTokens(8200, 1300)` prints `8k→1.3k` (input rounded to whole k, lowercase), and `formatCost(0.014)` prints `$0.0140` (4 decimals under $1). The SPEC-02 mockups and AC-70 expect `8.2K→1.3K` and `$0.014`. The SPEC-02 plan resolves it with brief-local formatters in `PrBrief/helpers.ts` and leaves the shared ones alone (the run drawer and trace depend on them). **Why it matters:** A spec Verify line copied from a mockup fails against the shared formatters. Check `src/lib/format.ts` before writing a number-format AC or test. **Where:** `client/src/lib/format.ts` (`formatTokens`, `formatCost`)

### 2026-12-05 · A new agent editor tab must also be added to `VALID_TABS` in the agents page
**What:** The agent editor's tabs are listed twice: `TABS` in `AgentEditor/constants.ts` (what is rendered) and `VALID_TABS` in `src/app/agents/[id]/page.tsx` (what `?tab=` accepts). A tab missing from `VALID_TABS` renders in the tab bar, but clicking it calls `router.replace(?tab=…)` and the page falls back to `config`, with no error. The skill detail has one list only (`DETAIL_TAB_KEYS` in `SkillDetail/constants.ts`). **Why it matters:** `AgentEditor` tests pass `tab` as a prop, so they never catch it. **Where:** `client/src/app/agents/[id]/page.tsx`, `client/src/app/agents/[id]/_components/AgentEditor/constants.ts`

### 2026-11-28 · A new `useTranslations(ns)` in a shared component makes older tests log `MISSING_MESSAGE` but still pass
**What:** Smart Diff made `diff-viewer` (`FileCard`, `CodeLine`, `GroupSection`) read `prReview.smartDiff.*` in addition to `shell`. `src/test/smoke.test.tsx` only provided `shell` messages, so it kept passing while logging `MISSING_MESSAGE` errors; it was fixed by adding `prReview` to its provider messages. Also, `diff-viewer` stays app-agnostic: finding cards are injected via the `DiffFindingApi.renderFinding` render prop from `DiffTab`, never by importing `FindingCard` from `src/app`. **Why it matters:** After adding a namespace to a shared component, grep its existing tests for `NextIntlClientProvider` messages and extend them — a green run is not proof here. **Where:** `client/src/components/diff-viewer/`, `client/src/test/smoke.test.tsx`

### 2026-11-27 · `FEATURE_MODELS` has a hand-written client mirror that `diff -r` of vendor/shared doesn't check
**What:** `client/src/lib/feature-models.ts` duplicates the `FEATURE_MODELS` registry from `vendor/shared/contracts/platform.ts`, because the client doesn't import runtime values from the vendored copy. M3 changed the `review_intent` default in both. Also, Settings → Models (`SettingsModels.tsx` `setModel`) always saves `provider:'openrouter'`, so any non-OpenRouter default is unreachable after the first pick. **Why it matters:** A default or new feature key changed only in the contracts silently diverges in the UI. Change both files together. **Where:** `client/src/lib/feature-models.ts`, `server/src/vendor/shared/contracts/platform.ts`

### 2026-11-21 · Per-run finding filters belong in `FindingsPanel` state; accept/dismiss needs no extra wiring
**What:** `ReviewRunAccordion` mounts one `FindingsPanel` per run, so a filter kept as `useState` in the panel is already scoped to its run. Keep the panel's derived views (counts, filtered list) as `useMemo` over the `findings` prop. `useFindingAction` invalidates `["reviews", prId]`, and the refetch sends new props, so counts stay in sync after accept or dismiss without manual cache patching. **Why it matters:** You don't need a new hook, a query param, or an optimistic update to add a client-side filter or counter. Add pure helpers in `helpers.ts` and test them directly. **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/` (`visibleFindings`, `severityCounts`), `src/lib/hooks/reviews.ts` (`useFindingAction`)

## Tool & Library Notes
<!-- Dependency, tooling, and CI quirks. -->

### 2026-12-12 · `@devdigest/ui` charts and cards: `Sparkline` needs 2 points, `LineChart` draws null as 0, `MetricCard` cannot show a "pt" delta
**What:** `Sparkline` (`vendor/ui/charts/Sparkline.tsx`) divides by `data.length - 1`, so one point gives NaN coordinates: render it only with at least 2 points. `LineChart` has no legend and turns a missing value into 0 (`s.data[i] ?? 0`), so drop incomplete trend points first (`completeTrend` in `lib/eval.ts`) and pass `w` (default max width is 620). `MetricCard` prints `Math.abs(delta).toFixed(2)`, which cannot show "+4pt" or a coloured value, so the eval screens use their own `components/eval/MetricTile`. In jsdom tests every lucide icon is also an `svg`: detect a sparkline with `querySelector("svg circle")`, not `svg` or `svg path`. **Why it matters:** These show up as a blank or NaN chart in the browser while tests stay green. **Where:** `client/src/components/eval/MetricTile/MetricTile.tsx`, `client/src/app/eval/agents/[id]/_components/AgentEvalView/TrendChart.tsx`

### 2026-12-12 · `@devdigest/ui` Modal has no portal; a muted ancestor makes it translucent
**What:** `Modal` (`vendor/ui/kit/Modal.tsx`) renders inline (`position: fixed`), so it inherits `opacity` and the stacking context of its parent. A dialog mounted inside a decided `FindingCard` (`opacity: 0.6`) showed page content through it. Fix without touching `vendor/**`: wrap it in `createPortal(<Modal …/>, document.body)` inside the dialog component, guarded by `typeof document === "undefined"`. RTL `screen` queries still find it. **Why it matters:** Any Modal mounted under an ancestor with opacity/transform/filter breaks the same way. **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/EvalCaseFromFindingDialog/EvalCaseFromFindingDialog.tsx`

### 2026-12-05 · `@devdigest/ui` gaps: no `ChevronUp`, no `MonoLink` `title`, no `--bg` token
**What:** `ChevronUp` is not an `IconName`, so use `Icon.ChevronDown` with `transform: rotate(180deg)`. `MonoLink` takes no `title` prop and `src/vendor/**` is off limits, so wrap the link in a `<span title>`. Background tokens are `--bg-primary` / `--bg-surface` / `--bg-hover` / `--bg-elevated`; `var(--bg)` does not exist and silently renders transparent. **Why it matters:** Plans written from a design screenshot name these, and typecheck catches only the icon. **Where:** `client/src/vendor/ui/icons.tsx`, `client/src/vendor/ui/styles.css`, `BlastRadiusCard/{PriorPrs,BlastTree}.tsx`

### 2026-12-05 · `vitest run` with a path under `[repoId]/[number]` finds no files; filter by name instead
**What:** Passing `src/app/repos/\[repoId\]/pulls/...` (or the unescaped path) to `vitest run` prints `No test files found`, because vitest treats the filter as a regex and the Next dynamic-segment brackets are character classes. `pnpm exec vitest run PrBrief` (a substring of the file name) works. Tests that need `scrollIntoView` (jsdom has none) assign `Element.prototype.scrollIntoView` in `beforeAll`, recording `this` to assert which element was scrolled. **Why it matters:** Every test under the PR detail route hits the bracket problem. **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx`

### 2026-11-27 · The `react-testing-library` skill assumes MSW and `userEvent`; this client has neither
**What:** `client/package.json` has only `@testing-library/jest-dom` and `@testing-library/react`. The existing tests use `fireEvent` and `vi.mock` of `src/lib/hooks/*`. The skill's mocking and anti-pattern sections recommend MSW and `@testing-library/user-event`. **Why it matters:** Follow the repo idiom when writing tests. Adding those deps is a separate decision for the user, not something to slip into a test change (the `test-writer` agent forbids it). **Where:** `client/package.json`, `.claude/skills/react-testing-library/SKILL.md`

### 2026-11-27 · `@devdigest/ui` `Textarea` and `Toggle` drop `aria-*` props; `Pencil` is not an `IconName`
**What:** `TextInput` spreads `...rest` onto its `<input>`, so `aria-label` works. `Textarea` (`vendor/ui/kit/Textarea.tsx`) and `Toggle` destructure only their own props, so an `aria-label` passed to them is silently dropped. The type checker doesn't complain about `Toggle`, and tests can't find the control by label. The workaround, without editing vendor code: wrap the control in `<div role="group" aria-label=…>` and query `within(getByRole("group", {name})).getByRole("textbox")`. Also, lucide's `Pencil` is exported only under the alias `Edit` (`icons.tsx`), so `icon="Pencil"` fails typecheck. **Why it matters:** These surprises come up in any form or test that uses these kit controls. **Where:** `client/src/app/repos/[repoId]/conventions/_components/ConventionCard/ConventionCard.tsx`

### 2026-11-26 · `@devdigest/ui` `Donut` always prints a `$x.xx` legend
**What:** `Donut` formats every legend value as `valuePrefix + value.toFixed(2)`, so counts show as `3.00`, and the legend can't be switched off. The skill Stats tab puts `Donut` in a fixed-size, `overflow: hidden`, `aria-hidden` wrapper that clips its legend, and renders its own count legend. **Why it matters:** For any non-money donut, reuse that wrapper instead of editing vendor code. **Where:** `client/src/app/skills/[id]/_components/SkillDetail/StatsTab/StatsTab.tsx`

### 2026-11-21 · CI `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` (overrides): local pnpm 12 vs CI pnpm 10
**What:** CI (`.github/workflows/*.yml`) installs with pnpm 10, while a local machine may run pnpm 12. pnpm 12 ignores the `"pnpm": { "overrides" }` field in `package.json`. Regenerating the lockfile with pnpm 12 (commit `67ebc52`) therefore silently dropped the lockfile's `overrides:` section, and with it the security pins. katex went back to 0.16 and postcss to 8.4.31. CI's pnpm 10 still read the overrides from `package.json`, so `pnpm install --frozen-lockfile` failed. **Fix:** keep `overrides` in `client/pnpm-workspace.yaml`, which both versions read, not in `package.json`. Then check the lockfile with both versions: `npx pnpm@10 install --frozen-lockfile --lockfile-only` and `pnpm install --frozen-lockfile`. **Why it matters:** Any lockfile change made with pnpm 12 can break CI, or silently remove the pins. **Where:** `client/pnpm-workspace.yaml`, `client/pnpm-lock.yaml`

## Recurring Errors & Fixes
<!-- Exact error text → root cause → fix. -->

### 2026-12-12 · `next build`: "Module not found: Can't resolve './contracts/knowledge.js'" for a runtime import from `@devdigest/shared`
**What:** Vitest and `tsc` resolve the `.js` specifiers inside `src/vendor/shared/index.ts` to `.ts`, but webpack in `next build` does not. So `import { SomeZodSchema } from "@devdigest/shared"` (a runtime value, not `import type`) passes tests and typecheck and fails only in the build. The client has always imported types only. Fix used for eval expectations: a client-local zod schema `ExpectationsSchema` in `src/lib/eval.ts`, plus a parity test in `eval.test.ts` that runs both it and the shared `EvalExpectations` over the same samples. **Why it matters:** Run `pnpm build` (not just `pnpm test`/`typecheck`) after the first runtime import from `@devdigest/shared`; otherwise a copy must be kept in sync by a test. **Where:** `client/src/lib/eval.ts` (`ExpectationsSchema`), `client/src/lib/eval.test.ts`

### 2026-11-21 · Fixed: "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)"
Supersedes: 2026-11-21 · "Updating a style property during rerender (borderColor) …" in FindingsPanel tests
**What:** `borderColor` and `borderWidth` are shorthands for all four sides. React treats them as conflicting with `borderLeftColor`/`borderLeftWidth` and warns whenever the shorthand value changes. In `FindingCard` that happens every time `focused` toggles, in tests and in the browser console. The fix is to set per-side longhands only (`borderTopColor`/`borderRightColor`/`borderBottomColor` + `borderLeftColor`, same for widths). **Why it matters:** A comment saying "all-longhand" is not enough: `borderColor` looks like a longhand but isn't. Any inline style that sets one border side differently must spell out all four sides. **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts` (`s.card`)

### 2026-11-21 · "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)" in FindingsPanel tests
**What:** This stderr warning appears in any test where a `FindingCard`'s `focused` prop changes, for example after the list is filtered or j/k moves focus. The cause is the card's existing inline style, which mixes the `borderColor` shorthand with `borderLeftColor`. It was already there and does not fail tests. **Why it matters:** Don't go hunting for the cause in your own change. To get rid of it, split the card's border into per-side properties in `FindingCard`. **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx` (`FindingCard`)

## Session Notes
<!-- Dated summaries — only for sessions that produced at least one insight above. -->

### 2026-11-21 · Findings severity icons + hover card in PR list and Timeline
- Added the shared `src/components/findings-summary` (`SeverityCountIcons`, `FindingsHoverCard`). It is used by the PR list's Findings column, which takes counts from the server and loads the popover list lazily via `usePrReviews`, and by Timeline run rows, which use findings from the already-loaded reviews keyed by `run_id`. See root `INSIGHTS.md` → "PR-list findings counts use latest review per agent".

### 2026-11-21 · Severity counters + filter in review runs (Agent runs tab)
- Added per-run «N CRITICAL · N WARNING · N SUGGESTION» chips to `FindingsPanel`. They filter client-side and combine with Hide low confidence. Counts are taken after the confidence filter. Levels with zero findings are hidden, except the active one, so the filter can always be cleared.
- `engineering-insights` was invoked manually at the end of the task (phase 3), not triggered automatically.

## Open Questions
<!-- Unresolved or unverified — not yet safe to act on. -->
