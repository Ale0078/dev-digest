# Retro ledger

Append-only log of `/retro` runs: one entry per reviewed multi-agent workflow, newest at the bottom. Written by the
`retro` skill (`.claude/skills/retro/SKILL.md`). Never edit or delete earlier entries. Proposals are suggestions; the
"Applied" line of an entry is the only part a later session may fill in, when the user applies one.

## 2026-12-05 · spec-creator · SPEC-01
**Mode:** in-context · **Session:** 67576320-36bc-421d-954d-7a2c6c32fc77 · **Request:** write the Project Context
spec from 4 design screenshots and a list of requirements, using spec-creator
**Totals:** agents 1 · runs incl. resumes 2 · subagent_tokens 360,113 · deep tokens — · wall — (agent time 531.5 s) ·
user interventions 4
**Outcome:** goal reached. `specs/SPEC-01-project-context.md` was written with 72 ACs. Agent self-check 13/13;
`lint-spec` 0 errors and 0 warnings, after pass 2 and after every later edit. The main session made 2 follow-up edits
(AC-73 footer, AC-74 skill-tab token estimate, OQ-12 → D19). Approved the same day.
**Trend:** first run

| # | Agent · description | Parallel with | subagent_tokens | Tool uses | Duration | Result |
|---|---|---|---|---|---|---|
| 1 | spec-creator · pass 1 (Discovery) | — | 153,530 | 50 | 222.8 s | Discovery Report: 7 Q, 6 UX, 12 gaps, 22 corner cases, no research |
| 2 | spec-creator · pass 2 (SendMessage resume) | — | 206,583 | 21 | 308.7 s | SPEC-01 WRITTEN: 6 US, 72 ACs, 28 ECs, 11 NFRs, 12 OQs |

### Per agent
- **spec-creator**
  - Hard: no blocking problems. The script test output earlier in the session showed one Grep error: ripgrep
    rejected a regex with a `(?!` lookahead. The largest Read result was 24.1k characters.
  - Easy: discovery was strong. It found the half-built pieces with `path:line` (the `## Project context` slot,
    `specs_read: []`, the `spec-${i}` labels, the missing `/repos/:id/context` route). It also found the design
    conflicts (`.devdigest/specs/` vs the glob; Edit vs the clone's `reset --hard`). Pass 2 passed the linter on the
    first try.
  - Duplicated: the main session and the agent both read `INSIGHTS.md` (script test output). The brief described the
    4 screenshots in prose, and the agent then read the images itself.
  - Missed:
    - Mandatory: the skill Context tab got no "≈ N tokens" estimate, although the user's request asked for token
      counting in both the agent and the skill tabs. The main session added it as AC-74 only after the user's
      follow-up.
    - Interpretation: D3 dropped the page footer as "not asked for". The user wanted to keep it, with "chunks"
      replaced by "tokens total" (AC-73).
  - Boundaries: none. It wrote only `specs/SPEC-01-project-context.md` and loaded only the allowed `security` skill.

### Workflow findings
- The user rejected the AskUserQuestion popup for the 7 relayed questions and answered in free text instead. The
  answer covered 4 points (editing, missing doc, coverage, versioning) plus "pick the easiest". The main session
  filled the rest with recommended defaults. Evidence: rejected tool call; the user's answer message.
- Pass 2 cost more than pass 1 (206.6k vs 153.5k subagent_tokens) with fewer tool uses (21 vs 50). Hypothesis: writing
  a 399-line spec plus a manual self-check of 72 ACs is output-heavy. Deep mode would confirm the split.
- About 4 of 12 OQs (OQ-8 to OQ-12) were defaults that the agent added on its own to make ACs testable: limits,
  performance targets, wrapper overhead. The user resolved one of them (OQ-12) after asking for an explanation.
  Evidence: the Spec Report under "Additional defaults"; the user's follow-up message.
- The handoff from pass 1 to pass 2 through SendMessage kept the agent's context. Pass 2 needed no clarification.

### Module insights
- [.claude] The Grep tool uses ripgrep without PCRE2, so lookahead `(?!…)` patterns fail. Agents that check spec lines
  with negative conditions should use two greps or a plain-text filter. Evidence: the spec-creator Grep error in the
  script test output.
- [.claude] Resuming spec-creator with SendMessage for pass 2 works and keeps the pass-1 context. A fresh agent is
  not needed. Evidence: pass 2 asked no questions and needed no re-discovery (21 tool uses).

### Proposals
1. **spec-creator.md + spec-authoring** — add a "Brief requirements" checklist. Pass 1 numbers every explicit
   requirement sentence in the brief (R1..Rn). Pass 2 maps each R to at least one AC in `## Traceability`, or to a
   decision that drops it. — effect: catches requirements that were silently not covered, such as the skill-tab
   tokens; fewer follow-up edits — confidence: high — evidence: AC-74 was added after approval-time review.
2. **Main-session brief for spec-creator** — keep the user's requirements as a numbered verbatim list (translated)
   and do not merge them into prose. — effect: proposal 1 becomes mechanical; fewer lost requirements — confidence:
   medium — evidence: in the brief, token counting for skills sat inside a prose paragraph.
3. **spec-creator.md, Pass 1** — for every visible design element the agent plans to drop (footer, coverage ring,
   buttons), ask keep / replace / drop instead of deciding "not asked for". — effect: fewer reversed decisions —
   confidence: medium — evidence: D3 dropped the footer; the user then asked for "tokens total".
4. **spec-creator.md, Pass 1 output → caller relay** — state that the caller relays questions as numbered text with
   defaults, not as an AskUserQuestion popup. Also put the defaults the agent plans to add on its own (limits,
   targets) into the Discovery Report. — effect: one round of answers instead of a rejected popup plus a follow-up —
   confidence: medium — evidence: the rejected popup; OQ-12 was raised only after the spec was written.
5. **spec-authoring linter** — add a check that every AC that mentions a UI counter or estimate in one Context tab has
   a sibling AC in the other tab. — effect: small. It is narrower than proposal 1 and partly overlaps it — confidence:
   low — evidence: AC-31 had no skill-tab counterpart.
6. **/retro usage** — run `/retro deep` on the next spec-creator run to measure the pass-2 output vs cache split before
   optimizing it. — effect: turns the pass-2 hypothesis into data — confidence: medium — evidence: pass 2 cost 206.6k
   tokens over 21 tool uses.

**Applied:** none
