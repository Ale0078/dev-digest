# Spec: Run cost badge
Spec ID: SPEC-01
Status: draft
Supersedes: none
Modules: server, client
Milestone: M1
Related: none
Approved: —

## Problem and user
A reviewer who runs paid agent reviews cannot see what each run costs, so they cannot tell which agents are worth
their price.

## Goals / Non-goals
### Goals
- G1 The reviewer sees the cost of every agent run and of every PR.
### Non-goals
- Backfilling cost for runs made before this feature.

## Glossary
- **run** — one execution of one reviewer agent on one PR.

## User stories
- US1 As a reviewer, I want to see the cost of each agent run, so that I can compare agents by price.

## Acceptance criteria (EARS)
- AC-1 [event] (US1) WHEN an agent run finishes with status done, the server shall store the run's cost in USD as reported by the review engine.
  Verify: test · integration — the stored run has the reported cost
- AC-2 [unwanted] (US1) IF the review engine reports the cost as unknown, THEN the client shall show "—" in the COST column.
  Verify: test · unit — the cell text is "—"
- AC-3 [withdrawn] — merged into AC-1

## Edge cases
- EC-1 Cost unknown for one chunk of the diff → AC-2
- EC-2 Runs made before the feature → non-goal

## Non-functional requirements
- NFR-1 [cost] The server shall compute the cost without extra LLM calls.
  Verify: inspection · review — no new provider call in the run path

## Interfaces
- `GET /repos/:id/pulls` — changed — returns the total cost per PR

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| LLM usage | review engine | LLM provider | untrusted | |
| Design: cost column | text in the brief | user | trusted | |

## Untrusted inputs
- LLM usage — a malformed or negative cost — validated as a non-negative number, otherwise treated as unknown (AC-2)

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2 | EC-1 | test |
| NFR-1 | NFR-1 | — | inspection |

## Decisions
- D1 Show unknown cost as "—" → accepted — user, 2026-12-05

## Open questions
None
