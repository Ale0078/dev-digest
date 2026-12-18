# Run log — SPEC-04 Export to CI
Plan: specs/plans/spec-04-export-to-ci.md · Spec: specs/SPEC-04-export-to-ci.md (Status: draft) · Started: 2026-12-18 · Base: f7bbf47 Add agent-runner
Pre-existing changes (not part of this run): INSIGHTS.md (M), specs/SPEC-04-export-to-ci.md, specs/designs/export-to-ci/, specs/plans/spec-04-export-to-ci.md

## Waves
| Wave | Stream | Status | Steps done | Blocked / notes |
|---|---|---|---|---|
| 1 | WS1 | DONE | 1, 2, 3, 4 | Migration `0016_purple_blue_shield.sql` generated, not applied. Deviations: `OctokitGitHubClient` optional `fetchImpl` (test-only, disables throttle/retry); `commitFiles` falls back to base only on 404; GitHub methods throw mapped `AppError`s; `mapGitHubError` exported; `CiRunStatus2` not added (undefined in plan). Main session then ran `npm ci` in reviewer-core and agent-runner → server typecheck green. |
| 2 | WS2 | DONE | 5, 6, 7, 8 | Server unit 393/394 (fail: `git-adapter-safety.test.ts` PAT scrub — reported pre-existing, untouched files); it-suite 182 passed. Deviations: optional env `DEVDIGEST_RUNNER_BUNDLE`; `overview`/`listRuns` in `CiSyncService`; AC-60 via `PUT /agents/:id`. Flags: zip declared-size residual risk (security review); client `POST /ci/refresh` must not send JSON content-type with empty body. |
| 2 | WS3 | DONE | 9, 10, 11 | Client 466 tests, typecheck, `next build`, pnpm@10 lockfile OK. Deviations: `CiRefreshBar` shared component, `test/ci-fixtures.tsx`, `CI_FAIL_ON_VALUES` moved to `lib/ci.ts`, zip sends `action:'files'`. Built against mocked hooks only — integration must confirm error codes/details and zip body. |

## Integration
- Step 12 (main session): `.claude/skills/pr-self-review/references/routing.md` — `agent-runner/src/**` added to `security` and `typescript-expert`; `agent-runner/CLAUDE.md` added to brief rules. (`unit-testing` still has no row — not changed.)
- `diff -r server/src/vendor/shared client/src/vendor/shared` → exit 0 — identical
- `cd server && pnpm typecheck && vitest run (unit)` → exit 1 — 393/394; the one failure `git-adapter-safety.test.ts` "scrubs a PAT left in origin by a pre-S1 clone" also fails on base `f7bbf47` (verified in a temp worktree) → pre-existing, not a gap
- `cd server && vitest run .it.test` → exit 0 — 182 passed, 5 skipped
- `cd agent-runner && npm run typecheck && npm test` → exit 0 — 24 passed
- `cd client && pnpm typecheck && pnpm test` → exit 0 — 466 passed
- `cd client && pnpm build` → exit 0
- `cd client && npx pnpm@10 install --frozen-lockfile --lockfile-only` → exit 0
- Verification 8 (domain imports no outer rings) → nothing printed; Verification 9 (reviewer-core / runner src / pulls untouched) → nothing printed
- Migrations: only `0016_purple_blue_shield.sql` + `meta/0016_snapshot.json` added, `_journal.json` modified
- `checks.mjs` → exit 0
- Seams: zip route body is `CiExportInput` (accepts `action:'files'`); `api.post('/ci/refresh')` sends no content-type without a body → OK

## Reviews (round 1)
- plan-verifier: GAPS (met 96 · partial 1 · not met 0 · not verifiable 0) — T40/NFR-7 keyboard test checks focusability only
- architecture-reviewer: CLEAN (critical 0 · major 0 · minor 0). vendor/shared byte equality confirmed separately by `diff -r` (Integration).
- security (security-review skill): 0 findings (path traversal, workflow/YAML injection, artifact parsing, SSRF, XSS via href, token leakage, SQL, workspace scoping checked). Accepted-by-design: same-repo PR authors can alter the checked-out runner/workflow (spec non-goal).
- correctness (code-review medium): 5 important · 4 nit — all cited lines opened and confirmed.

## Reviews (round 2 — fix diff)
- Integration re-run: vendor diff empty; server unit 395/396 (known pre-existing failure); it 185 passed; agent-runner 24; client 470; `next build` OK; V8/V9 empty; checks.mjs exit 0
- architecture-reviewer: not re-run (no findings in round 1)
- plan-verifier (delta): ALL MET (met 97 · partial 0 · not met 0 · not verifiable 0)
- correctness (fix diff): 1 important (CR-10, confirmed at `service.ts:87`); CR-2/3/4/6/8 OK

## Reviews (round 3 — CR-10 fix)
- Integration: server typecheck + it 187 passed; ci-export/ci-sync/github-ci-adapter 61 passed; unit 395/396 (known pre-existing); agent-runner typecheck OK; vendor diff empty
- correctness: main session read `service.ts:84-96` — matches the suggested fix; no new issue
- Loop end: no open critical/major; plan-verifier ALL MET (round 2 delta; round 3 touched only `service.ts` export + server tests)

## Gaps
| ID | Source | Sev | Owner | Round | Status (fixed / won't fix: reason / amendment n / open) |
|---|---|---|---|---|---|
| PV-1 | plan-verifier | major | implementer (test-writer paused) | 1 | fixed (round 1 fix) — NFR-7: `ExportCiWizard.test.tsx:434` never exercises Tab/Enter activation |
| CR-1 | code-review | major | implementer | 1 | fixed (round 1 fix) — user chose (a): delete other manifests under `.devdigest/agents/` in the same commit — leftover manifest of a deleted agent → two manifests, runner fails (`service.ts:148`, `bundle.ts:30`) |
| CR-2 | code-review | major | implementer | 1 | fixed (round 1 fix) — `updated_at >= lastSyncedAt` (local clock) can skip runs forever (`sync-service.ts:110`) |
| CR-3 | code-review | major | implementer | 1 | fixed (round 1 fix) — wizard `configKey` ignores `repo`, stale preview after repo change (`ExportCiWizard.tsx:83`) |
| CR-4 | code-review | major | implementer | 1 | fixed (round 1 fix) — `saveBlob` revokes object URL synchronously after click (`lib/ci.ts:95`) |
| CR-5 | code-review | major | user | 1 | won't fix: user accepted as part of the Q2 100-run gap — stored `running` run outside newest 100 never settles (`sync-service.ts:98`); related to accepted Q2 gap |
| CR-6 | code-review | minor | user | 1 | fixed (round 1 fix) — zip export nulls existing `pr_url` (`service.ts:120`) |
| CR-7 | code-review | minor | user | 1 | won't fix: single workspace in MVP — CI run unique key not workspace-scoped (`repository.ts:210`) |
| CR-8 | code-review | minor | user | 1 | fixed (round 1 fix) — hand-edited workflow silently replaced on Update config (`service.ts:99`) |
| CR-9 | code-review | minor | user | 1 | won't fix: covered by parent tests; user declined — InstallationRow/FailOnField/steps/CiRefreshBar not in own folders with tests (client/CLAUDE.md) |
| CR-10 | correctness r2 | major | implementer | 2 | fixed (round 2) — lists on `open === null ? base : CI_BRANCH`; fake keys by ref; tests CR-10a/b — CR-1 lists stale manifests on `base` but commits onto the open-PR branch head (`service.ts:87` vs `resetToBase: open === null`): leaves branch-only stale manifest; may 422 on re-export (sha:null for missing path). Fix: list on `open ? CI_BRANCH : base`; fake `listPaths` must key by ref |

## Result
Completed 2026-12-18 after 3 review rounds. Spec ready for `Status: implemented` (user runs spec-creator).

## Pending user actions
- Approve and apply the new migration (`cd server && pnpm db:migrate`)
- Run `/pr-self-review` before opening a PR
- Commit (not done by this run)

---
# Run — Amendment 1 (several agents per repository)
Started: 2026-12-18 · Base: 98b71a7 [lab 7]: Export to CI · Spec: SPEC-04 (draft; D26–D28, AC-6 withdrawn, AC-83–88) — user ran `/implement` after approving the amendment
Pre-existing changes (not part of this run): specs/SPEC-04-export-to-ci.md (D26–D28 edits); migration 0016 is applied to the local DB; local `ci_installations` emptied at the user's request.
Mode: single-agent (WS1 = A1.1–A1.5)

## Waves (A1)
| Wave | Stream | Status | Steps done | Blocked / notes |
|---|---|---|---|---|
| 1 | WS1 (single) | DONE | A1.1–A1.5 | Migration `0017_noisy_darkstar.sql` generated, not applied (drizzle-kit did not prompt). Server unit 399/400 (known pre-existing failure), it 191 passed; agent-runner 24; client 471; checks.mjs OK; vendor diff empty. V6 has one expected hit (`client/src/lib/ci.test.ts:72`, kept by plan). Deviations: test literal `WORKFLOW` renamed; `prepare()` reads installation/slugs after `effectiveSkills`. |

## Reviews A1 (round 1)
- Integration: implementer ran V1–V9 + checks.mjs (single-agent mode); main session re-checked vendor diff → empty
- plan-verifier: met 41 · partial 1 (AC-T10/V6 — plan inconsistency, accepted `client/src/lib/ci.test.ts:72`) · not met 0
- architecture-reviewer: ISSUES (critical 0 · major 1 · minor 1)
- security (security-review, scoped to the A1 diff): 0 findings (agent name in `jobs.review.name` rejected: author-controlled, label only, no secrets context)
- correctness (code-review medium, whole branch): 5 important · 3 nit — confirmed by opening the lines: A1-CR2 (`service.ts:156` slug before lock, zip no lock), A1-CR4 (`sync-service.ts:99` 404 throws), A1-CR5 (no `conclusion` handling in sync)

## Gaps A1
| ID | Source | Sev | Owner | Round | Status |
|---|---|---|---|---|---|
| A1-AR1 | architecture | major | implementer | 1 | open — unique violation (23505) on `ci_installations` not mapped to AppError (`repository.ts:150`) |
| A1-CR2 | code-review | major | implementer | 1 | open — slug allocated before lock; zip takes no lock → same slug, overwrite/500 (`service.ts:78,156`) |
| A1-CR4 | code-review | major | implementer | 1 | open — Refresh before the per-agent workflow exists on the default branch → 404 stored as row error (`sync-service.ts:99`) |
| A1-CR1 | code-review | major | user | 1 | open — 0017 `slug NOT NULL` fails if `ci_installations` has rows (contradicts D26-6 no-legacy) |
| A1-CR3 | code-review | major (pre-existing) | user | 1 | open — gate/skills snapshot stored at export, before merge |
| A1-CR5 | code-review | major (pre-existing) | user | 1 | open — cancelled runs stored as failed |
| A1-CR6 | code-review | nit | user | 1 | open — `${{` in agent name breaks job name |
| A1-CR7 | code-review | nit (pre-existing) | user | 1 | open — FailOnField save error silent |
| A1-CR8 | code-review | nit (pre-existing) | user | 1 | open — `wizardErrorKind` misses `github_unavailable`/`github_actions_forbidden` |
| A1-AR2 | architecture | minor | user | 1 | open — repository derives `manifestPath` via `agentPaths` |
