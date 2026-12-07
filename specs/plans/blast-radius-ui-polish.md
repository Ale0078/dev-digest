## Development Plan: Blast Radius — match the design (UI polish)
**Goal:** Make the Blast radius block on the PR Overview tab match the design screenshots, and show endpoints/crons per symbol as acceptance criterion P1 requires.
**Parent plan:** `specs/plans/blast-radius.md` (all of its constraints still apply, especially C13–C18 and C14 "every string from blast.json").
**Modules touched:** client only. The server and the contract already provide everything (`downstream[].endpoints_affected`, `downstream[].crons_affected`).
**Non-goals:** No server, contract, or MCP changes. No new dependencies. Real cron job names are out of scope, because the index stores only the expression or `job:<kind>`.

### Design references (read as images)
- Full page: `/private/var/folders/gy/p4z81qvx45x5m3ykys1h95rh0000gn/T/pasted-image-7.png`
- Tree card: `/Users/alexalex/Library/Caches/JetBrains/Rider2026.3/air/prompt-attachments/AIR_Screenshot_2026-12-05_13-22-08.png`
- Graph card: `/Users/alexalex/Library/Caches/JetBrains/Rider2026.3/air/prompt-attachments/AIR_Screenshot_2026-12-05_13-22-19.png`

### Changes (client, `client/src/app/repos/[repoId]/pulls/[number]/_components/`)
| # | Where | Design → change |
|---|---|---|
| U1 | `OverviewTab/OverviewTab.tsx` (+ its `styles.ts`) | Put `IntentCard` and `BlastRadiusCard` side by side in a two-column grid: equal columns, a gap of about 16px, and items stretched to equal height. Below about 1100px, collapse to one column with a CSS media query or `minmax`/`auto-fit` (inline styles cannot hold media queries, so prefer `gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))"`). The description section stays full-width below. Check whether `IntentCard` renders its `SectionLabel` outside its card. Change only what the grid needs, and keep Intent's look. |
| U2 | `BlastRadiusCard.tsx` | Move the title inside the card as the first row: a small muted icon (for example `GitBranch`/`Share2`, or whatever close icon `@devdigest/ui` `IconName` has), then "BLAST RADIUS" in uppercase, letter-spaced, muted, at about 12px, 600 weight. Remove the outer `SectionLabel`. The loading and error states sit inside the same card shell. |
| U3 | `BlastStats.tsx`, `styles.ts` | One inline row per stat: muted icon (16px), **bold number** and label at the same font size (about 14–15px). The number uses the primary text colour, the label the secondary. Gap of about 20px between stats. |
| U4 | `BlastRadiusCard.tsx`, `styles.ts` | Tree/Graph as a segmented control. The container has a dark inset background (`var(--bg)` or a similar token), a 1px border, radius about 8px and padding 3px. Each segment has no border and padding about 4px 12px. The active segment is filled (`var(--bg-elevated)`/hover token) in primary text; the inactive one is muted. Keep `role="group"` + `aria-pressed`. |
| U5 | `BlastTree.tsx`, `styles.ts` | The symbol row is a full-width button with a subtle background (`var(--bg-hover)` or similar) and radius about 6px. It holds a chevron, the accent-coloured `Code` icon, the name in mono rendered as `name()`, then the caller count pushed to the right edge (`marginLeft: auto`, muted). Do not put the `()` into i18n; it is code syntax. Keep `aria-expanded` and the expand/collapse aria-labels. |
| U6 | `BlastTree.tsx`, `styles.ts` | Show the callers under an expanded symbol as a tree. The list has a 1px left border (`var(--border)`), indented under the chevron. Each item starts with a short horizontal connector (a pseudo-element is not possible inline, so use a small 10px-wide span with a top border, or similar), then the `↳` glyph (muted), then the `file:line` link in mono, muted (text-secondary), with no caller function name. The link stays the `MonoLink` with the same `githubBlobUrl` href. Put the caller function name in the link's `title` attribute so it is not lost. |
| U7 | `BlastTree.tsx` | **Functional:** remove the per-caller chips. Under the caller list, at symbol level and indented like the list, render the `d.endpoints_affected` chips (Globe, accent) in a wrapping row, then the `d.crons_affected` chips (Clock, warn colours) in their own row. Crons stay visually separate from endpoints. |
| U8 | `helpers.ts`, `blast.json` | Add a human cron label: `cronLabel(expr)` returns an i18n key + params for common expressions: `0 * * * *` → hourly; `*/N * * * *` → every N min; `0 H * * *` → daily; `0 H * * D` → weekly. A `job:<kind>` value shows `<kind>`. Anything else shows the raw expression. The chip text is `<expr> (<label>)` when a label exists, for example `0 * * * * (hourly)`. All words come from new `blast.json` keys (`cron.hourly`, `cron.everyMinutes`, `cron.daily`, `cron.weekly`, `cron.withLabel`). |
| U9 | `PriorPrs.tsx`, `styles.ts` | Put a 1px divider above the section. The toggle is a full-width bordered row (radius about 8px, padding about 12px 16px) with a History icon, the title (about 14px, 600 weight), and a count badge next to the title, plus the chevron at the far right (Down when collapsed, Up when open). The expanded list sits inside the same bordered box. |
| U10 | `BlastGraph.tsx` | Compare with the graph screenshot. Make node boxes use the card border and radius. Give the changed symbol and endpoint nodes an accent border. Draw edges as thin muted curves. Put the legend under the graph with round dots. Change only what clearly differs. |

### Tests
- Update `BlastRadiusCard.test.tsx` for U7: endpoints and crons are rendered once per symbol, under the callers, and not per caller. Keep the cron/endpoint separation assertion. Update any assertion that expected the caller function name as visible text (it is now the link `title`). Add a cron-label assertion (`0 * * * * (hourly)`).
- Add `cronLabel` cases to `helpers.test.ts`.
- Every other existing card test must still pass unchanged in intent: stats, expand/collapse, link href, no-callers, degraded badge + Resync, graph toggle, prior PRs, capped label.
- The e2e flow `e2e/specs/09-blast-radius.flow.json` waits for `0 * * * *`. A substring wait still matches the new chip text; adjust only if it does not.

### Verification
1. `cd client && pnpm typecheck && pnpm test` exits 0, with no `MISSING_MESSAGE`.
2. `grep -rn "MAX_CALLERS_PER_SYMBOL\|\b20\b" client/src/app/repos/\[repoId\]/pulls/\[number\]/_components/BlastRadiusCard/` returns empty.
3. No string literals in JSX except the `↳` glyph, `()` and separators.

### Change after review (2026-12-05)
- U1 was reverted at the user's request. The Intent card is full-width above Blast radius again, as in commit 3402fd1. The OverviewTab and IntentCard files are unchanged from that commit.
- U2 was reverted at the user's request. The Blast radius title is a `SectionLabel` (icon `Workflow`) outside the card again, matching the Intent card header.
