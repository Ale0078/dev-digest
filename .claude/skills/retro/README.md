# retro

**Version:** 1.0.0 · **Scope:** Shared (workflow analytics) · **Status:** draft, pending human review

User-run (`/retro [deep] [since <ISO time>] [<which workflow>]`) retrospective of a multi-agent workflow from the
current session. It covers tokens, the number and order of agents, parallelism, what each agent found hard or easy,
duplicated information, what was missed, and concrete improvement proposals. The result goes to the chat and one
entry is appended to `docs/retro/ledger.md`.

Deliberately **not** covered, to avoid duplication:
- engineering lessons about the code → `engineering-insights` (`INSIGHTS.md`);
- the implementation run log → `implement` (`specs/plans/<slug>.run.md`);
- reviewing code, plans or specs → `code-review`, `plan-verifier`, `spec-authoring`.

## Files
| File | What |
|---|---|
| `SKILL.md` | Procedure: scope → collect (in-context, optional deep) → analyse → propose → chat + ledger |
| `references/ledger-template.md` | Ledger file header and entry template |
| `scripts/session-stats.mjs` | Deep mode: parses the session transcript and its subagent transcripts, prints a bounded Markdown digest (`--json` for raw data). Read-only |

## Changelog
| Version | Date | Changes |
|---|---|---|
| 1.0.0 | 2026-12-05 | Initial version: in-context and deep modes, analysis checklist, proposals, ledger with trend |

## Decisions
| Topic | Decision | Why |
|---|---|---|
| Trigger | Manual only: `disable-model-invocation: true`; not called from `/implement`, hooks or agents | User's choice (2026-12-05), at least for now |
| Output | Chat + append-only `docs/retro/ledger.md` | User's choice (2026-12-05) |
| Module insights | Go into the ledger entry, tagged by module; not into `INSIGHTS.md` | User's choice (2026-12-05) |
| Scope | Analytics **and** proposals; proposals are text only, applied by the user in a separate request | User's choice (2026-12-05) |
| Data source | In-context by default; `deep` adds the transcript script | User's choice (2026-12-05): in-context is cheap, deep is opt-in |
| Analysis by | The main session, from the context and the bounded digest; it never opens the raw `.jsonl` files | The transcripts are megabytes. A digest keeps the retro cheap |
| Dollar cost | Not computed | Prices change and are not in the repo; token counts are exact. Add a price table later if needed |
| Two token metrics | `subagent_tokens` (notification) and deep "summed over API calls" are reported separately | Measured on 2026-12-05: spec-creator, 2 passes: 154k + 207k `subagent_tokens` vs 4,072k summed over calls (95% cache read) |

## Transcript format (verified 2026-12-05, Claude Code 2.1.311)
- Main transcript: `~/.claude/projects/<cwd, non-alphanumerics → '-'>/<session id>.jsonl`.
- Subagents: `<session id>/subagents/agent-<id>.jsonl` with `agent-<id>.meta.json` (`agentType`, `description`,
  `spawnDepth`).
- `assistant` entries carry `message.id`, `message.model` and `message.usage` (`input_tokens`,
  `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`). One message is split into several
  entries that repeat the same usage, so the script de-duplicates by `message.id`.
- Tool results are `user` entries with `tool_result` items (`is_error`, `tool_use_id`). A subagent's final report is the
  `message` input of its `SubagentHandback` tool call.
- The current session id is in the env var `CLAUDE_CODE_SESSION_ID`.

This format is internal to Claude Code and can change between versions. If the script prints nothing useful, check
these fields first.

## Sources
- The local transcript files listed above, inspected in this repo on 2026-12-05 (no public doc describes this format).
- Skill frontmatter (`disable-model-invocation`, `argument-hint`, `$ARGUMENTS`): the same conventions as
  `.claude/skills/implement/SKILL.md` and `.claude/skills/pr-self-review/SKILL.md` in this repo, and
  https://code.claude.com/docs/en/skills
