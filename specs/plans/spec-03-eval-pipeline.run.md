# Run log — SPEC-03 Eval pipeline (M6)
Plan: specs/plans/spec-03-eval-pipeline.md · Spec: specs/SPEC-03-eval-pipeline.md · Started: 2026-12-12 · Base: 92146cd Created spec and implementation plan
Pre-existing changes (not part of this run): `.claude/skills/unit-testing/evals/*/graders/*.md` (18 files, AD), `evals/skills/unit-testing/fixtures/.gitkeep` (AD)

## Waves
| Wave | Stream | Status | Steps done | Blocked / notes |
|---|---|---|---|---|
| 0 | G0 (user) | DONE | G0 | spec + plan committed in 92146cd |
| 1 | WS1 | DONE | 1 | deviations: run-record block placed after `Provider` in knowledge.ts; `EvalExpectationOutcome` extends `EvalExpectation.innerType()` (ZodEffects). Handoff: no length cap on untrusted text in contracts — WS2 routes should bound it |
| 2 | WS3 | DONE | 9–13 | R2 hit: runtime `EvalExpectations` import fails `next build` → client-local `ExpectationsSchema` + parity test (insight recorded). Extra: `components/eval/{MetricTile,fixtures.ts}`. Open: hard-coded "Skills Lab" breadcrumb (NFR-5); TrendChart draws null as 0. Client typecheck/test (351)/build green |
| 2 | WS2 | DONE | 2–8 | migrations 0014_free_nightshade / 0015_skinny_metal_master generated without prompt (not applied). Deviations: `db/schema.ts` barrel edited; `prFilesToDiffText` lives in `reviews/helpers.ts` (re-exported by diff-loader, avoids adapters import); `eval_runs.workspace_id` NOT NULL; errored case → `expectations: []`; rate limit 10/min on run start; every `buildApp` reaps running eval runs. AC-86 (Docker stopped) left to main session |

## Integration
- V1 `diff -r` vendor/shared → empty
- V2 reviewer-core typecheck + test → exit 0 (48 tests)
- V3 server typecheck + unit → exit 0 (36 files, 342 tests)
- V4 server `.it.test` → exit 0 (19 files, 149 tests)
- V5 `verify:l06` without LLM keys → exit 0 (5 files, 29 tests). Docker-stopped half (AC-86) → user action
- V6 client typecheck + test → exit 0 (56 files, 351 tests)
- V7 client build → exit 0
- V8 migrations: only new 0014/0015 + snapshots, `_journal.json` modified
- V9 onion greps → no output
- `checks.mjs` → exit 0

## Reviews (round 1)
- plan-verifier: GAPS (met 131 · partial 3 · not met 0 · not verifiable 10) — partial: C13/NFR-5 ("Skills Lab" hard-coded), AC-59 (no test for invalid/unlabeled counts in run summary)
- architecture-reviewer: ISSUES (critical 0 · major 0 · minor 3 · info 1) — A1 `components/eval/fixtures.ts` test-only in shared tier; A2 client-local `ExpectationsSchema` (parity test already exists → no change needed); A3 `RunEvalControl` calls domain hooks (accepted, precedent `components/project-context`)
- correctness (code-review medium): 2 important (confirmed) · 7 nit
- security: 0 findings (workspace scoping, mass assignment, config_snapshot exposure, LEFT JOIN, injection, XSS checked; 9 candidates rejected below confidence 8)

## Fix round 1
- implementer fix mode: DONE — G-1…G-5, M-1…M-4, M-6 fixed (G-5: dialog portaled to body; other eval modals checked, no opacity ancestor)
- correctness on fix diff: 0 important · 2 nit (N-1 failed `recordResult` leaves no trace of the errored case, progress stays k-1/N, its cost dropped; N-2 delete-modal Cancel keeps `actionError`, which then shows above the list)
- plan-verifier delta: met 134 · partial 0 · not met 0 · not verifiable 10 (user-owned only: G1, D1–D4, AC-70/71/72, AC-86, NFR-6). Note: its first V4 run had 1 transient it-file failure (unnamed); rerun and main-session run green
- Integration re-run: V1, V3 (343), V4 (150), V5 (30), V6 (359), V7, V9, checks.mjs → all exit 0

## Gaps
| ID | Source | Sev | Owner | Round | Status |
|---|---|---|---|---|---|
| G-1 | correctness `eval/repository.ts` `recordResult` | major | implementer | 1 | fixed — FK violation when a snapshot case is deleted mid-run → run fails |
| G-2 | correctness `eval/executor.ts` `execute` | major | implementer | 1 | fixed — one failed `recordResult` aborts the whole run (AC-40) |
| G-3 | plan-verifier C13/NFR-5 + correctness | major | implementer | 1 | fixed — hard-coded "Skills Lab" in `AgentEvalView.tsx`, `EvalDashboard.tsx` |
| G-4 | plan-verifier AC-59 | major | implementer | 1 | fixed — test for invalid/unlabeled counts in run summary |
| G-5 | user (manual test, screenshot) | major | implementer | 1 | fixed — "Turn into eval case" dialog renders transparent: kit `Modal` has no portal and is mounted inside FindingCard root with `opacity: 0.6` (muted = decided finding) |
| M-1…M-4, M-6 | correctness nits (reviews cache on delete; silent delete/confirm errors; load-failed message; agent name w/o runs; MetricTile/RunProgress tests) | minor | implementer | 1 | fixed — fixed with the default selection (user did not pick) |
| M-5 | architecture A1 `components/eval/fixtures.ts` | minor | — | 1 | won't fix: default, placement accepted |
| M-7 | WS3 TrendChart null → 0 | minor | — | 1 | won't fix: default, kit LineChart takes numbers only |
| G-9 | correctness `0015` NOT NULL without backfill | minor | — | 1 | won't fix: covered by gate G1 (counts must be 0 before migrate, plan R3) |
| A-2 | architecture: client-local `ExpectationsSchema` | minor | — | 1 | won't fix: parity test already exists (`lib/eval.test.ts`) |
| A-3 | architecture: `RunEvalControl` calls domain hooks | minor | — | 1 | won't fix: accepted, precedent `components/project-context` |

## Pending user actions
- G1: approve applying migrations 0014 / 0015 to the dev DB (check `eval_cases` / `eval_runs` counts are 0 first)
- D1: sensitivity demo + ≥ 8 confirmed cases (AC-70/71/72); D2: NFR-4 timing into PR; D3: inspections
- run `/pr-self-review`, then commit

## Round 2 candidates (minor, awaiting user)
- N-1 failed `recordResult` leaves no stored trace of the errored case; progress stays k−1/N; its cost dropped
- N-2 delete-modal Cancel keeps `actionError`, error then shows above the case list

## Result
- plan-verifier: all code/test rows met; 10 not verifiable (user-owned)
- architecture: 0 critical/major · security: 0 · correctness: 0 important open
- Insights: +2 → client/INSIGHTS.md (by WS3: runtime import from vendor/shared breaks `next build`; by fix round: kit `Modal` has no portal, inherits ancestor opacity). Main session: nothing new
