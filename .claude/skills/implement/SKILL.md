---
name: implement
description: "Runs an approved DevDigest Implementation Plan (specs/plans/<slug>.md) from the main session: precheck, implementer streams in waves, one integration run of the plan's Verification section, then plan-verifier, architecture-reviewer and a correctness review in parallel, and a review → fix loop of at most 3 rounds (critical/major fixed automatically, minors by the user's choice, test gaps to the implementer, plan amendments for out-of-plan architecture fixes) with delta re-verification and a run log next to the plan. Use when the user types /implement <plan path>. Orchestration only: the agents and skills it calls hold the rules. Not for writing specs or plans (the user runs spec-creator and implementation-planner by hand; the planner is started here only in amendment mode), and not the pre-PR gate (/pr-self-review)."
disable-model-invocation: true
metadata:
  version: "1.0.0"
---

# Run plan

You are the **main session**. You start agents, relay questions to the user, run the integration checks, and keep the
run log. You write no feature code yourself, except steps the plan assigns to the main session (`.claude/**`).
Never commit, push, apply migrations, or run `/pr-self-review` (root `CLAUDE.md`).

Input: a plan path (`$ARGUMENTS`). With no path, list `specs/plans/*.md` and ask which one.

## 1. Precheck
- Run `engineering-insights` phase 1 for the modules in the plan's "Modules touched".
- Read the plan. It needs: a Steps table, an Execution table, a Verification section and Acceptance criteria. If one
  is missing, stop and tell the user what is missing; they fix the plan with `implementation-planner`.
- Read the spec in "Requirements source". If its status is `draft`, ask the user whether to go on anyway.
- Record the baseline: `git status --short` and `git log -1 --oneline`. Files already dirty are not part of this run;
  list them in the run log.
- Create the run log `specs/plans/<slug>.run.md` from the template at the end of this file.

## 2. Implement in waves
Read the Execution table. A stream whose agent is `test-writer` runs as an `implementer` stream (see step 5).
For each wave, in order:
- Start one `implementer` per stream of the wave, **all in one message**, so they run in parallel. Single-agent
  plans have one stream: run it without stream mode (the implementer then runs the full Verification itself, and you
  can skip step 3).
- Stream brief (keep it to this; the agent reads the plan itself):
  ```
  Plan: specs/plans/<slug>.md · Stream mode: WS<n> (steps <list>)
  Files owned by other streams (do not edit, not deviations): <list>
  Already done by earlier waves: <stream → status, one line each>
  ```
- Main-session streams (`.claude/**` steps): do them yourself, after the agent streams of the same wave.
- After the wave, append each Implementation Report's Status, Steps table and "Not done / blocked" to the run log.
  If a stream is BLOCKED or PARTIAL on a step that a later wave depends on, stop and ask the user.

## 3. Integration
Run the plan's Verification section once, in order. Keep the full output in logs and read only the end:
`L="$(git rev-parse --git-dir)/implement-logs"; mkdir -p "$L"; <cmd> > "$L/<n>.log" 2>&1; echo "exit=$?"; tail -n 40 "$L/<n>.log"`.
Then run `node .claude/skills/pr-self-review/scripts/checks.mjs` to catch a package the Verification section missed.
A failure goes to the implementer as a gap (step 5). Do not fix it yourself.

## 4. Review in parallel
Collect `git status --short` and the changed-file list (minus the baseline from step 1). In **one message**, start:
- `plan-verifier`: the plan path and the spec path;
- `architecture-reviewer`: the changed files, `git diff` of them, and every stream's "Handoff to reviewers";
- the correctness review: run the `code-review` skill at `medium` on the working tree. If that skill is not available
  in this session, put "run `/code-review`" under the user actions instead.

If any step's "Skills to apply" includes `security`, or the spec's `## Untrusted inputs` is not `None`, also run the
`security-review` skill. If it is not available, list it as a user action.

Append the verdicts and counts to the run log.

## 5. Review → fix loop (at most 3 rounds)
Turn the findings into gaps:
- plan-verifier `Gaps → owner`, as given;
- architecture-reviewer findings → owner `implementer`;
- correctness and security findings that you confirmed by opening the cited line → owner `implementer`;
- integration failures from step 3 → owner `implementer`.

Triage, then ask once per round:
- **critical and major** (and every plan-verifier gap and integration failure) are fixed without asking.
- **minor**: ask with one **AskUserQuestion** (`multiSelect`) which to fix. The rest are `won't fix`.
- Gaps with owner `user`, and findings you could not confirm: ask before fixing.
- `won't fix` items go to the run log with the reason, and every later reviewer brief carries them as
  "Known and accepted, do not report".

**Plan amendment.** A fix that needs a file outside the plan, or that contradicts the plan, cannot go to the
implementer: in fix mode it would come back BLOCKED. Architecture findings often look like this (move code to another
ring, add a port or repository). Send those findings to `implementation-planner` in amendment mode, with the plan path.
Show the addendum to the user. Once approved, append it to the plan under `## Amendment <n>` and treat its steps as gaps.

Then fix with one `implementer`: the brief `Plan: <path> · Fix mode: only these gaps` and the gap rows (ID, evidence,
expected result). Test gaps go to it too, as gap rows that name the test to add.

`test-writer` is paused to save tokens: never start it from this skill. A gap or a stream that names `test-writer` as
owner or agent goes to `implementer` instead.

Re-review only what the fix touched:
- re-run step 3;
- `plan-verifier` in delta mode, with the previous report, the re-checked IDs and the files changed since;
- `architecture-reviewer` on the files the fix changed, if any of its findings were in the round;
- the correctness review on the fix diff.

The loop ends when there is no open critical or major, and plan-verifier says ALL MET. After 3 rounds with gaps
still open, stop and ask the user. Do not start a fourth round on your own.

## 6. Finish
- If plan-verifier says ALL MET, tell the user the spec is ready for `Status: implemented` (they run `spec-creator`
  for that themselves). This skill never starts `spec-creator`.
- Run `engineering-insights` phase 3 with the "Candidate insights" of every agent report, plus your own.
- Close the run log, and reply with: final verdicts, open gaps, files ready to commit (not committed), migrations to
  approve, and "run `/pr-self-review` before opening a PR".

## Run log template (`specs/plans/<slug>.run.md`)
```
# Run log — <feature>
Plan: specs/plans/<slug>.md · Spec: <path> · Started: <date> · Base: <git log -1 --oneline>
Pre-existing changes (not part of this run): <paths | None>

## Waves
| Wave | Stream | Status | Steps done | Blocked / notes |

## Integration
- `<command>` → exit <code> — <summary>

## Reviews (round <n>)
- plan-verifier: ALL MET | GAPS (met · partial · not met · not verifiable)
- architecture-reviewer: CLEAN | ISSUES (critical · major · minor)
- correctness: <counts | user action> · security: <counts | not needed | user action>

## Gaps
| ID | Source | Sev | Owner | Round | Status (fixed / won't fix: reason / amendment n / open) |

## Pending user actions
- <migrations to approve · /pr-self-review · commit>
```
