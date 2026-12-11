# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Onion Architecture for `server/`: dependency rule, routes/service/repository/adapter rings, checklist |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-ui-architecture](frontend-ui-architecture/SKILL.md) | Frontend | Code organization: where components, constants, helpers, business logic and data access live; import boundaries; Next.js structure |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [unit-testing](unit-testing/SKILL.md) | Full-stack | Plain `*.test.ts` rules: fixed clock, cleanup, fakes only at I/O boundaries, LLM via `MockLLMProvider`, no dynamic snapshots, `// Expected:` comment per assertion |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [spec-authoring](spec-authoring/SKILL.md) | Shared | Feature specs (SPEC-NN): template, EARS acceptance criteria with verification methods, traceability, design and corner-case checklists, untrusted inputs (OWASP LLM), linter |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Read per-module `INSIGHTS.md` at task start; append only substantive new lessons at task end |
| [implement](implement/SKILL.md) | Shared | User-run `/implement <plan>`: implementer waves, one integration run, plan-verifier ∥ architecture-reviewer ∥ code-review, a ≤ 3-round review → fix loop (plan amendments, delta re-verification), run log |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Pre-PR self review: typecheck + related tests, routes changed files to the matching skills + a correctness reviewer (parallel, cached), blocks `gh pr create`/`merge` on any unwaived critical (hook gate) |
| [retro](retro/SKILL.md) | Shared | User-run `/retro [deep]`: retrospective of a multi-agent workflow in this session (tokens, agents, order, parallelism, per-agent hard/easy/duplicated/missed, proposals); chat + append-only `docs/retro/ledger.md`. Manual only |

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via Task tool | Subagent orchestration |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
