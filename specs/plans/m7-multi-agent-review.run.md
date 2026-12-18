# Run log — M7 Multi-Agent Review
Plan: specs/plans/m7-multi-agent-review.md · Spec: specs/SPEC-04-multi-agent-review.md (draft; user chose to proceed) · Started: 2026-12-18 · Base: f7bbf47 Add agent-runner
Pre-existing changes (not part of this run): INSIGHTS.md, specs/SPEC-04-multi-agent-review.md, specs/designs/multi-agent-review/, specs/plans/m7-multi-agent-review.md

User decisions before the run: Q1 cost format → existing `formatCost` (plan amended); Q2–Q5 → plan defaults.

## Waves
| Wave | Stream | Status | Steps done | Blocked / notes |
|---|---|---|---|---|
| 1 | WS0 foundation | DONE | 1, 2, 3 | Migration `0016_lush_tomorrow_man.sql` generated (ADD COLUMN + FK ON DELETE SET NULL + index), not applied. `prReview.runReview.runAll` removed → old `RunReviewDropdown` breaks until WS2. Server typecheck needed `npm ci` in reviewer-core (env, done by main session; typecheck now exit 0). |
| 2 | WS1 server | PARTIAL→effectively DONE | 4, 5, 6, 7, 8 | it-tests 15 pass; `mcp-bridge.it` skipped (mcp/dist missing → main session builds mcp in Integration). Unit: 1 failure `git-adapter-safety.test.ts` (claimed pre-existing, outside diff; verify in Integration). |
| 2 | WS2 client-A | DONE | 9–15 | client typecheck 0, `pnpm test` 433 pass. Drawer → `components/run-trace`, FindingCard/EvalCaseFromFindingDialog → `components/finding-card` (+ `extraActions`). `useMultiRunLanes` returns only lanes present in `/runs` (no placeholder). `pnpm build` left to Integration. +1 client INSIGHTS entry. |

## Integration
- WS3 client-B → DONE (steps 16–18), 86 tests; stray files briefly written to server/ were removed (verified: none left).
- `diff -r server/src/vendor/shared client/src/vendor/shared` → exit 0 — identical
- server typecheck + unit → exit 1 — 342/343; only `git-adapter-safety.test.ts` "scrubs a PAT…" fails: pre-existing (adapter + test untouched by this diff)
- mcp build → exit 0; server `.it.test` → exit 0 — 20 files / 158 tests incl. `multi-agent-review.it`, `reviews.it`, `mcp-bridge.it` (NFR-13)
- client `pnpm build` → exit 0 — `/multi-agent` and `/multi-agent/[id]` built
- client typecheck + test → exit 0 — 72 files / 471 tests
- runtime `@devdigest/shared` import grep → only pre-existing `client/src/lib/eval.test.ts:21` (untouched)
- drizzle/db imports in services/routes → none
- forbidden paths (agent-runner, mcp, reviewer-core, migrations) → only new 0016 files + journal
- `checks.mjs` → exit 0

## Reviews (round 1)
- plan-verifier: GAPS (met 64 · partial 4 · not met 0 · not verifiable 2 [NFR-9 manual]); V4 build exit confirmed 0 by main session
- architecture-reviewer: ISSUES (critical 0 · major 0 · minor 1 · info 2)
- correctness (`code-review` medium): important 3 · pre_existing 1 · nit 2 — two importants confirmed by reading code
- security (`security-review`): no findings

## Reviews (round 2 — delta)
- Integration re-run: diff -r empty; server typecheck + `.it.test` 20/158 pass; client build 0; client typecheck + test 72/479 pass; checks.mjs 0
- plan-verifier (delta): ALL MET (70 met; NFR-9 manual accepted)
- correctness (main session read of fix diff): no new issues; noted G13 minor — with `?repo=` in the URL, the sidebar repo switch is reverted on Configure run (won't fix: narrow, entry only from a PR link)

## Gaps
| ID | Source | Sev | Owner | Round | Status |
|---|---|---|---|---|---|
| G1 | plan-verifier AC-34 | gap | implementer | 1 | fixed |
| G2 | plan-verifier AC-31 | test gap | implementer | 1 | fixed |
| G3 | plan-verifier AC-12 | test gap | implementer | 1 | fixed |
| G4 | plan-verifier AC-46 | test gap | implementer | 1 | fixed |
| G5 | plan-verifier AC-38/AC-9 | test gap | implementer | 1 | fixed |
| G6 | code-review ConfigureRun.tsx:38 | important (confirmed) | implementer (amendment) | 1 | fixed via amendment 1 (approved: user "fix what you consider essential") — `?pr=` from another repo than stored `dd-repo` → PR not preselected (AC-8) |
| G7 | code-review [id]/page.tsx:76 | important (confirmed) | implementer (amendment) | 1 | fixed via amendment 1 — FindingCard links use stored active repo, not the multi-run PR's repo |
| G8 | code-review run-executor.ts:129 | important | — | 1 | won't fix: user accepted plan Q3 default (all launches parallel) |
| G9 | code-review service.ts:153 | pre_existing | — | 1 | won't fix: rare DB failure mid-insert; same as pre-existing single-run path; boot reaper clears stuck runs |
| G10 | code-review RunReviewDropdown.tsx:149 | nit | implementer | 1 | fixed |
| G11 | code-review routes.ts:33 | nit (legacy) | — | 1 | won't fix: legacy pattern, out of scope |
| G12 | architecture components→lib/hooks | minor | — | 1 | won't fix: promotion justified; recorded as insight |

## Round 3 — user request after manual test (Amendment 2, SPEC-04 D20)
| ID | Source | Sev | Owner | Round | Status |
|---|---|---|---|---|---|
| G14 | user: no way back to a multi-run | major | implementer | 3 | fixed — B1–B7 (list page `/multi-agent`, Configure run → `/multi-agent/new`, `GET /multi-agent-runs?repoId=`) |

Integration (round 3): diff -r empty; server typecheck + `.it.test` 20 files / 159 pass; client build + typecheck + test 73 files / 486 pass; checks.mjs 0. Main-session check: `listMultiAgentRuns` is one workspace-scoped query (group + PR filtered by workspace, repo filter); AC-51..56 covered by `RecentRuns.test.tsx` (test titles re-labelled to match spec ids by main session) and the it-test.

## Pending user actions
- NFR-9 manual keyboard walk-through (menu → Configure run → results → trace drawer)
- Spec SPEC-04: EC-25 (deleted agent name) and cost wording now differ from the code/decisions — update via spec-creator; then `Status: implemented`
- Approve applying migration 0016 to the dev DB (only needed for manual UI checks)
- Run `/pr-self-review` before opening a PR
- Commit (only on explicit request)
