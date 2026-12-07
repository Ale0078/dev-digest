# Run log — SPEC-01 Project Context (M5)
Plan: specs/plans/spec-01-project-context.md · Spec: specs/SPEC-01-project-context.md · Started: 2026-12-05 · Base: aeafa1c [lab 5 | part 1]: Finished sdd workflow
Pre-existing changes (not part of this run): .claude/skills/README.md, .claude/skills/retro/**, INSIGHTS.md, docs/README.md, docs/retro/ledger.md, specs/SPEC-01-project-context.md, specs/plans/spec-01-project-context.md (the plan itself)

## Waves
| Wave | Stream | Status | Steps done | Blocked / notes |
|---|---|---|---|---|
| 1 | WS1 (contracts + reviewer-core) | DONE | 1, 2, 3 | First the `ContextDocType` enum was `spec/doc/insight`, which contradicts the spec (Glossary, AC-4, AC-13). Gap G-WS1-1 changed it to `specs/docs/insights`. checks.mjs not run by the agent (auto-mode classifier denied); runs in Integration. Reviewer-core 34 tests, server contracts 18 tests, client typecheck green. |
| 2 | WS2 (server) | DONE | 4–12, 17 (server/reviewer-core README) | Migration `0013_cold_wallow.sql` generated, not applied. Server typecheck green; 269 unit tests and 88 integration tests pass. Deviation, justified: `?path=` uses a loose string schema so traversal and unlisted paths return 404 (AC-11) instead of 422. checks.mjs denied by the classifier; runs in Integration. |
| 2 | WS3 (client) | DONE | 13–17 (client) | 175 client tests pass. Extra edits: `VALID_TABS` in `agents/[id]/page.tsx`, `src/test/context-fixtures.tsx`, `skills-fixtures.tsx` gained the context namespace. Interpretations: AC-22 lets a checked unreadable row be unchecked; NFR-8 has no real keyboard test (buttons only). |

## Integration
- `diff -r server/src/vendor/shared client/src/vendor/shared` → exit 0 — identical
- `cd reviewer-core && npm run typecheck && npm test` → exit 0 — 34 tests
- `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'` → exit 0 — 269 tests
- `cd server && pnpm exec vitest run .it.test` → exit 0 — 88 tests
- `cd client && pnpm typecheck && pnpm test` → exit 0 — 175 tests
- `node .claude/skills/pr-self-review/scripts/checks.mjs` → exit 0 — all packages pass

## Reviews (round 1)
- architecture-reviewer: ISSUES (critical 0 · major 1 · minor 2). The review is partial: the agent could not open the scratchpad diff and read only the project-context module and grep results. All 3 findings confirmed by the main session.
- correctness (code-review medium): 10 findings → 2 major (C-1, C-2), 7 minor (C-3…C-9), 1 duplicate of A-3. C-1, C-2, C-5 and C-6 confirmed by reading the cited lines.
- security: no findings with confidence ≥ 8.
- plan-verifier: GAPS (met 54 · partial 6 · not met 0 · not verifiable 3). Gaps: S10 (user), AC-22 (user), and test gaps AC-16, AC-26, AC-28, AC-29/NFR-8 (assigned to implementer because test-writer is paused).

## Gaps
| ID | Source | Sev | Owner | Round | Status |
|---|---|---|---|---|---|
| G-WS1-1 | main session (wave-1 check) | major | implementer | wave 1 | fixed |
| A-1 | architecture: shared `DocPreviewDrawer` calls `useContextFile` (client/src/components/project-context/DocPreviewDrawer/DocPreviewDrawer.tsx:8) | major | implementer | 1 | open |
| A-2 | architecture: no `ContainerOverrides` field or mock for the `scanCloneDocs` adapter (server/src/platform/container.ts:204) | minor | implementer | 1 | open |
| A-3 | architecture: port file imports `ScannedDoc` from the adapter (server/src/modules/project-context/types.ts:2); also flagged by code-review | minor | implementer | 1 | open |
| C-1 | code-review: `forRun` reads saved paths without checking roots or exclusions (service.ts:181), so `node_modules/x.md` or `.git/x.md` attached via the API is injected | major | implementer | 1 | open |
| C-2 | code-review: `truncateToTokens` starts at `lo = min(max, len)` untested (helpers.ts:98); for multi-token chars the 8k cap (NFR-6) is exceeded | major | implementer | 1 | open |
| C-3 | code-review: `file()` re-walks the whole clone per preview (service.ts:105) | minor | implementer | 1 | open |
| C-4 | code-review: synchronous tokenization of up to 1 MB docs, ~20 counts per truncation (service.ts:190) | minor | implementer | 1 | open |
| C-5 | code-review: the match predicate doesn't require `.md` with custom roots (service.ts:72) | minor | implementer | 1 | open |
| C-6 | code-review: `forRun` errors fail the whole run (run-executor.ts:258) | minor | implementer | 1 | open |
| C-7 | code-review: Context tab flashes the old order after Save (ContextTab.tsx:44, both tabs) | minor | implementer | 1 | open |
| C-8 | code-review: unbounded `Promise.all` reads in `forRun` (service.ts:178) | minor | implementer | 1 | open |
| C-9 | code-review: toggling a skill's global `enabled` doesn't invalidate `agent-context` (client hooks/skills.ts:186) | minor | implementer | 1 | open |
| P-S10 | plan-verifier: `?path=` uses a loose schema instead of `ContextDocPath` (needed for AC-11 404) | — | user | 1 | open |
| P-AC22 | plan-verifier: a checked unreadable row keeps its checkbox enabled | — | user → implementer | 1 | open |
| P-AC16 | plan-verifier: Refresh test does not assert the new path renders | test | implementer | 1 | open |
| P-AC26 | plan-verifier: no test shows "N of M attached" changing on toggle | test | implementer | 1 | open |
| P-AC28 | plan-verifier: no test shows rows rendered swapped after drag | test | implementer | 1 | open |
| P-AC29 | plan-verifier: no keyboard-only (Enter/Space) action test (AC-29, NFR-8) | test | implementer | 1 | open |

## Pending user actions
- Approve and apply migration 0013 (generated only)
- /pr-self-review
- commit
