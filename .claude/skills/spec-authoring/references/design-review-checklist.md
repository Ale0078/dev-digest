# Design review checklist

Use it in discovery, on every design source: text, images in `designs/<slug>/`, and the current UI in code. Each "no"
becomes a design gap (G#), a corner case (E#), a question (Q#), or a UX proposal (UX#). Do not invent the answer.

## 1. Inventory
- [ ] Every screen, dialog, drawer, and popover the feature needs is shown or described.
- [ ] Every entry point is known: navigation item, button, deep link, command palette, MCP tool.
- [ ] Every exit is known: success, cancel, close, back, navigate away mid-action.

## 2. States (per screen or component)
| State | Ask |
|-------|-----|
| Loading | What shows while data loads? Skeleton or spinner? Is the layout stable? |
| Empty | First use vs "filtered to nothing" vs "nothing exists yet": different texts and calls to action? |
| Error | Which errors can the user fix (validation, missing API key), and which can they only retry (network, LLM, GitHub)? Is there a retry? |
| Partial | Some items failed or are still running: what shows? (e.g. one agent run failed, the others are done) |
| Stale | Data changed elsewhere (another tab, a background run): refresh, invalidate, or mark as stale? |
| Disabled | Why is an action disabled, and does the UI say why? |
| Unknown or null values | `null` cost, missing author, deleted branch: shown as `—`, never as `0` or `$0.00`. |
| Long content | Long titles, paths, model names, many findings: truncate, wrap, scroll, paginate? |
| Many items | Behaviour at 0, 1, typical, and the largest realistic count. |
| Permissions or scope | Data from another workspace or repo must never show. |

## 3. Flows
- [ ] Undo or confirmation for destructive actions (delete, dismiss, overwrite).
- [ ] Double submit and repeated clicks while a request is in flight.
- [ ] Long-running work (agent runs): progress, cancel, what survives a page reload.
- [ ] Refresh and deep links restore the same view (filters, selected tab).
- [ ] Concurrency: the same PR reviewed twice, a run finishing while the user edits.

## 4. Consistency with the current product
- [ ] Reuses existing building blocks in `client/src/vendor/ui` (kit, primitives, shell) instead of new look-alikes.
  Note known limits from `client/INSIGHTS.md` (e.g. some kit components drop `aria-*` props).
- [ ] Wording matches existing i18n namespaces in `client/messages/en/*.json`; new strings go into the namespace of
  the screen.
- [ ] Matches existing patterns for the same thing elsewhere (severity icons, run timeline, findings panel, cost
  display).
- [ ] Does not contradict a decision in `docs/adr/` or an `INSIGHTS.md` entry of the touched modules.

## 5. Accessibility and i18n
- [ ] Keyboard path for every action; visible focus; focus returns after a dialog closes.
- [ ] Every control has a label; icons are not the only signal; colour is not the only signal (severity, status).
- [ ] Every user-visible string comes from i18n; numbers, dates, and currency are formatted by locale.

## 6. UX improvement prompts
Look for: fewer steps to the main outcome; sensible defaults; inline errors next to the cause, with a retry; optimistic
updates where safe; guidance in empty states; showing cost or time before an expensive action; consistency with the
closest existing screen. Write each as UX# with benefit, cost, and whether it changes scope.
