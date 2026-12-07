---
name: spec-authoring
description: "How to write and check DevDigest feature specs (SPEC-NN) for spec-driven development: the spec template, EARS acceptance criteria with a Verify line each, edge cases, non-functional requirements, interfaces, inputs and provenance, untrusted inputs (incl. OWASP LLM risks), traceability and decisions, plus design-review and DevDigest corner-case checklists and a deterministic linter (scripts/lint-spec.mjs). Use when writing, reviewing, or changing a spec in specs/ or <module>/specs/, when reading a spec's acceptance criteria to plan or verify work, or when the user asks for EARS requirements. Not for implementation plans (specs/plans/), docs of shipped behaviour, or code-level security review (use security)."
metadata:
  version: "1.0.0"
---

# Spec authoring

A spec says **what** DevDigest must do and **why**, as requirements that can be tested. It never says **how**: files,
layers and steps belong to the implementation plan. The `spec-creator` agent follows this skill, and so does anyone
who edits a spec by hand.

## Files

| File | Read when |
|------|-----------|
| `references/template.md` | You write or check a spec. It is the single source of the format, field rules, stable IDs and the Verify line |
| `references/ears.md` | You write acceptance criteria or NFRs. It has the five patterns, our conventions, flagged words, and examples |
| `references/design-review-checklist.md` | You analyse designs or the current UI: states, flows, consistency, a11y and i18n, UX prompts |
| `references/devdigest-corner-cases.md` | You look for edge cases: PRs and diffs, runs, LLM, persistence, cross-module, UI |
| `references/untrusted-inputs.md` | You fill "Inputs and provenance" and "Untrusted inputs" |
| `scripts/lint-spec.mjs` | You check a finished spec: `node .claude/skills/spec-authoring/scripts/lint-spec.mjs <spec.md>` |

## Rules in short

1. **Placement.** A feature in one module goes to `<module>/specs/`; one that spans modules goes to `specs/`. The file
   is named `SPEC-NN-<slug>.md`, and `NN` is global across all specs folders (never `server/clones/**`).
2. **Every section of the template, in its order.** Write `None` in a section that has nothing.
3. **Every AC** has an EARS pattern tag, exactly one `shall`, a named system part, a trace `(US#)` or `(NFR-#)`, and a
   `Verify: <method> · <level> — <observable>` line.
4. **Every NFR** has a category, a measurable `shall` statement, and a Verify line.
5. **Traceability is complete**:
   - every US has at least one AC;
   - every edge case maps to an AC, `non-goal`, or an OQ;
   - every US and NFR has a row in the Traceability table that lists its ACs;
   - every untrusted input has a handling bullet.
6. **Stable IDs.** Never renumber IDs once a spec has been shown. Mark a removed AC `[withdrawn]` instead. Others cite
   IDs as `SPEC-NN/AC-n`.
7. **Status.** `draft` → `approved` (by the user, with the date in `Approved:`) → `implemented`. A change to an
   approved spec is a new spec with `Supersedes`.
8. **Decisions are recorded** in `## Decisions`: the user's answers and which UX proposals were accepted or rejected.
   Assumed defaults go to `## Open questions` as `status: assumed: …`.

## Self-check before you hand a spec over

- [ ] `lint-spec.mjs` exits 0. Read every warning (vague terms) and fix it or justify it.
- [ ] No AC describes implementation (files, classes, columns) beyond the existing interfaces named in `## Interfaces`.
- [ ] Every requirement comes from the user, a cited source, or an accepted UX proposal. Nothing is invented.
- [ ] Each corner case from discovery that applies is an EC.
- [ ] Each [unwanted] AC states what the user sees, not only what the server does.
- [ ] Every statement about existing behaviour was checked in the code in this session.

## Using the acceptance criteria downstream

- **Planning** (`implementation-planner`): the requirement IDs are the spec's `AC-n` and `NFR-n`, cited as
  `SPEC-NN/AC-n`. They are not renumbered, and each AC's Verify line is the starting point for the planned test.
- **Verification** (`plan-verifier`): one verdict per `SPEC-NN/AC-n` and `NFR-n`, checked against its Verify line.
