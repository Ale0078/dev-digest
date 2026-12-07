# implement

**Version:** 1.0.0 · **Scope:** Shared (orchestration) · **Status:** draft, pending human review

User-invoked (`/implement specs/plans/<slug>.md`; formerly drafted as `run-plan`) orchestration for the implementation half of the spec-driven
pipeline: implementer waves → integration → plan-verifier ∥ architecture-reviewer ∥ correctness review → review → fix
loop (≤ 3 rounds) → delta re-verification → run log. It holds no coding, review, or spec rules. Those stay in the agents
(`.claude/agents/*.md`) and the skills they load.

Deliberately **not** covered, to avoid duplication:
- how to plan streams and waves → `implementation-planner` (Execution table);
- how a stream behaves → `implementer` → Stream mode;
- how to verify → `plan-verifier` (full and delta mode);
- the pre-PR gate → `pr-self-review` (user-run);
- specs → `spec-creator` + `spec-authoring`.

## Why it exists
Without it, every fresh chat improvised the order of agents, the stream briefs, when to run the full suites, and when
to stop fixing. That cost tokens: full suites ran in every stream, and full re-verification ran after every fix.

## Changelog
| Version | Date | Changes |
|---|---|---|
| 1.0.0 | 2026-12-05 | Initial version: precheck, waves, integration, parallel reviews, 3-round review → fix loop, plan amendments, delta re-verification, run log |

## Decisions
| Topic | Decision | Why |
|---|---|---|
| Model invocation | `disable-model-invocation: true` | It starts many paid agents; the user decides when |
| plan-verifier timing | Right after integration, in parallel with the reviewers | The implementer already writes the plan's tests; plan-verifier turns what is missing into a concrete gap list |
| test-writer | Not used; test gaps go to the implementer in fix mode | User's choice (2026-12-05), to save tokens. To bring it back, revert this row and step 5 |
| Spec and plan | Not part of this skill; spec-creator and implementation-planner are run by hand | User's choice (2026-12-05) |
| Bug finding | `code-review` skill, not architecture-reviewer | architecture-reviewer's do-not-report list excludes correctness bugs |
| Full suites | Once in integration, not per stream | Streams in one checkout would run them on each other's half-done work, and green runs repeat the same output |
| Re-verification | plan-verifier delta mode | Fixes touch a few rows. Not met and partial rows are always re-checked |
| Fix loop | ≤ 3 rounds; critical/major fixed automatically, minors by the user's multiSelect, the rest logged as won't fix and passed to later reviewers | User's choice (2026-12-05); stops endless cycles, and accepted findings are not raised again |
| Out-of-plan fixes | `implementation-planner` amendment mode, user approves, appended to the plan | Implementer fix mode is bounded by the plan's file list; architecture fixes often need new files |
| Run log location | `specs/plans/<slug>.run.md` | Survives a crashed session, next to the plan it belongs to |

## Sources
- Subagents, parallel runs, only the final message returns: https://code.claude.com/docs/en/sub-agents
- Skills, `disable-model-invocation`, `$ARGUMENTS`: https://code.claude.com/docs/en/skills
- Plan, then build in a fresh context; verification as evidence; writer ≠ reviewer: https://code.claude.com/docs/en/best-practices
- Orchestrator with parallel workers and clear briefs: https://www.anthropic.com/engineering/multi-agent-research-system
- Keep only short tool output in context: https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- Repo: `.claude/agents/README.md` (pipeline, shared contracts), root `INSIGHTS.md` (implementer cannot edit `.claude/**`; test output size measurements)
