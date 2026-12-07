# EARS acceptance criteria

EARS (Easy Approach to Requirements Syntax): Mavin, Wilkinson, Harwood, Novak, *Proc. 17th IEEE International
Requirements Engineering Conference (RE'09)*, 2009, pp. 317–322, DOI
[10.1109/RE.2009.9](https://doi.org/10.1109/RE.2009.9). It started at Rolls-Royce. The author's guide is
<https://alistairmavin.com/ears/>.

## The five patterns

| Tag | Pattern | Use for |
|-----|---------|---------|
| `[ubiquitous]` | The <system> shall <response>. | Always true, no keyword |
| `[state]` | WHILE <precondition>, the <system> shall <response>. | Behaviour during a state |
| `[event]` | WHEN <trigger>, the <system> shall <response>. | Reaction to an event |
| `[optional]` | WHERE <feature is included or enabled>, the <system> shall <response>. | Behaviour only when an option is on |
| `[unwanted]` | IF <unwanted trigger>, THEN the <system> shall <response>. | Errors, failures, misuse |

**Complex requirements.** EARS allows zero or many preconditions, zero or one trigger, one system name, and one or
many responses (Mavin's ruleset). The author's page shows WHILE before WHEN:
`WHILE <precondition>, WHEN <trigger>, the <system> shall <response>.` Tag it with every pattern used: `[state+event]`.

**Our conventions** go beyond EARS. The linter enforces them:
- **WHERE goes first** in a complex requirement: `WHERE … , WHILE … , WHEN … , the … shall …`. Mavin's page does not
  show where WHERE sits, so this is our convention.
- **One `shall` and one response per criterion.** EARS allows many responses. We split them because each AC needs its
  own verdict in `plan-verifier`'s traceability matrix. This follows INCOSE's rule against combinators ("and", "or",
  "and/or").
- **The system part is named.** It is one of `the client`, `the server`, `the review engine`, `the MCP server`, or
  `DevDigest`.
- **Keywords in capitals** (WHEN, WHILE, IF … THEN, WHERE), so the linter and readers find them.

## Writing rules

1. **Observable response.** It is something a test, a person, or a measurement can see. "shall show `—` in the COST
   column" works. "shall handle cost correctly" does not.
2. **Numbers, not adjectives.** `within 2 s at p95`, `at most 50 items per page`, `100 000 lines`.
3. **No implementation.** No file names, classes, or columns, except an existing interface the feature must keep
   (see `template.md` → Interfaces).
4. **Triggers are events, preconditions are states.** "WHEN the run finishes" is an event. "WHILE a run is in progress"
   is a state. Do not write "WHEN the run is running".
5. **Unwanted behaviour has its own criterion.** Do not hide errors inside an event AC ("… shall save, or show an
   error"). Write a separate `[unwanted]` AC.
6. **Positive statements.** Write what the system does. "shall not" is allowed only for a real prohibition, e.g. a
   security or privacy rule.

## Words the linter flags

Vague terms (INCOSE Guide for Writing Requirements, rule R7, and its performance variant, rule R34): `some`, `any`,
`several`, `many`, `a few`, `a lot of`, `almost`, `nearly`, `about`, `approximately`, `sufficient`, `adequate`,
`user-friendly`, `easy`, `fast`, `quickly`, `efficient`, `robust`, `intuitive`, `seamless`, `appropriate`, `properly`,
`correctly`, `as needed`.

Escape clauses (INCOSE rule R8): `where possible`, `if possible`, `as far as possible`, `as much as possible`,
`if necessary`, `as appropriate`, `as required`, `to the extent necessary`.

Open-ended and optional wording: `etc.`, `and so on`, `and/or`, `should`, `may`, `might`, `could`, `would`,
`TBD`. The INCOSE text for open-ended clauses (R9) was not verified, so these are our convention.

## Examples (DevDigest)

Good:
- `AC-1 [event] (US1) WHEN an agent run finishes with status done, the server shall store the run's cost in USD as reported by the review engine.`
- `AC-2 [unwanted] (US1) IF the review engine reports the cost as unknown, THEN the client shall show "—" in the COST column.`
- `AC-3 [state] (US2) WHILE an agent run is in progress, the client shall show a Cancel button on that run's row.`
- `AC-4 [optional] (US3) WHERE the workspace has a GitHub token configured, the server shall import PR comments with the PR.`
- `AC-5 [state+event] (US2) WHILE an agent run is in progress, WHEN the user clicks Cancel, the server shall mark the run as cancelled within 5 s.`

Bad → fixed:
- "The system should show costs quickly and correctly." Three problems: `should`, a vague word, and no named part.
  → `[event] WHEN the PR list loads, the client shall show each PR's total cost within the same response.`
- "WHEN the import fails the server shall retry and notify the user." This is two responses, and failure belongs in an
  unwanted AC. → `[unwanted] IF the GitHub import returns 5xx, THEN the server shall retry it at most 3 times.` and
  `[unwanted] IF the import still fails after 3 retries, THEN the client shall show the import error with a Retry button.`
