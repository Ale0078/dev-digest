# Ledger template

## File header (only when `docs/retro/ledger.md` does not exist yet)

```markdown
# Retro ledger

Append-only log of `/retro` runs: one entry per reviewed multi-agent workflow, newest at the bottom. Written by the
`retro` skill (`.claude/skills/retro/SKILL.md`). Never edit or delete earlier entries. Proposals are suggestions; the
"Applied" line of an entry is the only part a later session may fill in, when the user applies one.
```

## Entry

```markdown
## <YYYY-MM-DD> · <label>
**Mode:** in-context | deep · **Session:** <session id> · **Request:** <one line: what the user asked for>
**Totals:** agents <n> · runs incl. resumes <n> · subagent_tokens <n | —> · deep tokens <total | —> (output <n>,
cache hit <n%>) · wall <duration | —> · user interventions <n>
**Outcome:** <goal reached? checks and their results, fix rounds>
**Trend:** <vs <date> · <label>: tokens ±x%, agents ±n, duration ±x%, interventions ±n | first run>

| # | Agent · description | Parallel with | subagent_tokens | Tool uses | Duration | Result |
|---|---|---|---|---|---|---|

### Per agent
- **<agent>** — hard: … · easy: … · duplicated: … · missed: … · boundaries: <none | …>

### Workflow findings
- <finding> — evidence: <source>

### Module insights
- [<module>] <non-obvious lesson for that module> — evidence: <source>

### Proposals
1. **<target>** — <change> — effect: <…> — confidence: <high|medium|low> — evidence: <…>

**Applied:** none
```
