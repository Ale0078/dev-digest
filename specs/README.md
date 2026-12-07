# specs — cross-module

Feature specs that touch more than one module. Single-module features go in `<module>/specs/`
(`server/`, `client/`, `reviewer-core/`, `mcp/`). Implementation plans live in [`plans/`](plans/).

New specs are written by the [`spec-creator`](../.claude/agents/spec-creator.md) agent in two passes:
1. **Discovery.** It returns questions, design gaps, corner cases, UX proposals, and research findings.
2. **Your answers.**
3. **The spec file**, with `Status: draft`.

The caller then checks the file with the linter. You approve it, and `implementation-planner` plans from it.

## Format

The [`spec-authoring`](../.claude/skills/spec-authoring/SKILL.md) skill is the single source of the format:
- [template](../.claude/skills/spec-authoring/references/template.md): sections, field rules, stable IDs, the Verify
  line;
- [EARS rules](../.claude/skills/spec-authoring/references/ears.md);
- checklists for designs, DevDigest corner cases, and untrusted inputs.

Check a spec with:

```bash
node .claude/skills/spec-authoring/scripts/lint-spec.mjs specs/SPEC-NN-<slug>.md
```

## Naming and lifecycle

- **File name.** `SPEC-NN-<slug>.md`. `NN` is global across every specs folder in the repo.
- **Design sources.** Mockup images and notes go in `designs/<slug>/`, next to the specs folder that will hold the
  spec.
- **Status.** `draft` → `approved` (by the user, with the date in `Approved:`) → `implemented`.
  - An approved or implemented spec is not rewritten. A change is a new spec with `Supersedes: SPEC-NN`.
  - Plans and verification reports cite requirements as `SPEC-NN/AC-n`.
- **Legacy files.** `M<n>-*.md` files are specs in the older format. They are not renamed or migrated.
