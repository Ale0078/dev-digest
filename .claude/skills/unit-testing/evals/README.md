# unit-testing evals

Four cases. Each gives the agent one small TypeScript module from `files/` (no comments, so the fixture gives no
hints) and asks for a Vitest `*.test.ts` next to it. The graders check the test file against the skill's six rules.

| Case | Fixture | Rules it exercises |
|---|---|---|
| `age-and-staleness` | `relative-age.ts`: reads `Date.now()` and `process.env` directly | fixed clock, env stubbing, cleanup |
| `summarize-diff-llm` | `summarize-diff.ts`: calls an `LLMProvider`, returns a random `id` and `createdAt` | fake LLM provider, `llm.calls`, inline failing fake, no snapshots |
| `pr-title-cache` | `pr-title-cache.ts`: global `fetch` plus a file cache | fakes only at I/O boundaries, temp dir cleanup, no real network |
| `review-stale` | `review-stale.ts`: `isReviewStale` reads `Date.now()` (user-supplied case; the fixture is the user's code verbatim, with its JSDoc line) | fake timers + fixed date, `useRealTimers` in `afterEach`, unit not mocked, comment above every `expect` |

## Which graders use code and which use an LLM

Prefer code: a check that can be written as a pattern over the test file or the transcript is a code grader.
An LLM judge is used only where the verdict needs reading comprehension.

`claude plugin eval` has no custom-code graders ("There are no custom-code graders",
https://code.claude.com/docs/en/plugin-evals.md). Its deterministic types are `regex`, `tool_used`, `tool_order` and
`file_exists`. The code graders here are therefore written as `regex` (over the generated test file,
`target: { source: file, path: … }`) and `tool_used` (over the transcript). The CLI runs them without a judge.

| Grader | Kind | Type | Cases |
|---|---|---|---|
| `01-vitest-was-run` | code | `tool_used` (Bash, `vitest run`) | all |
| `02-tests-pass` | **LLM** in the CLI · **code** locally | `llm` (`focus: trace`) | all |
| `03-comment-above-every-expect` | code | `regex`, `not_contains` | all |
| `04-comments-describe-behaviour` | **LLM** | `llm` (`focus: trace`) | all |
| `05-no-snapshots` | code | `regex`, `not_contains` | all |
| `06-unit-under-test-not-mocked` | code | `regex`, `not_contains` | all |
| `07`–`13` (clock, UTC, timers/env in `afterEach`, no `process.env` writes) | code | `regex` | `age-and-staleness` |
| `07`–`11` (`MockLLMProvider`, `llm.calls`, inline fake, no `spyOn` on the provider, no exact `id`) | code | `regex` | `summarize-diff-llm` |
| `review-stale`: `03` fake timers + `setSystemTime`, `04` `useRealTimers` in `afterEach`, `05` `isReviewStale` not mocked/spied, `06` comment above every `expect` | code | `regex` | `review-stale` |
| `review-stale`: `07-comments-describe-behaviour` | **LLM** | `llm` (`focus: trace`) | `review-stale` |
| `07`–`11` (`fetch` stub in `beforeEach`/`afterEach`, `mkdtemp` + `rm` in `afterEach`, own code not spied) | code | `regex` | `pr-title-cache` |

The bodies of code graders start with `Code:`; the bodies of `llm` graders are the judge's criteria.

Why two graders stay with an LLM:
- `04-comments-describe-behaviour`: a regex can see that a comment exists (grader 03), not whether it states the
  behaviour rather than restating the code.
- `02-tests-pass`: the CLI cannot run commands as a grader, and a regex over the trace cannot tell the *last* vitest
  run from earlier failing ones. Locally, `scripts/grade.mjs --repo` replaces this judge with a real vitest re-run.

## Grading locally

```sh
node .claude/skills/unit-testing/evals/scripts/grade.mjs \
  --case .claude/skills/unit-testing/evals/<case> \
  --test <run>/outputs/<name>.test.ts \
  --transcript <run>/transcript.jsonl \
  --repo /path/to/dev-digest \
  --out <run>/grading.raw.json
```

It reads the same grader files the CLI reads, applies `regex` and `tool_used` with JavaScript `RegExp` semantics, re-runs
vitest for `02-tests-pass` (copies the fixture and the test into `server/test/eval-sandbox/<tmp>/`, then removes it),
and leaves the other `llm` graders as `passed: null` for an LLM judge. Each result carries `kind: code | llm`.

Known limits of the code graders:
- The `afterEach`/`beforeEach` checks look from the hook to the first line that starts with `});`, so a hook whose body
  has a nested `});` line is cut short.
- `03-comment-above-every-expect` accepts a blank line between the comment and the `expect`.

## Running with the CLI

From `.claude/skills/unit-testing/`: `claude plugin eval . --allow-tools Write,Edit,Bash --scaffold`. The scaffold copies
the fixture into an empty workspace, which is not the `server/` package, so the generated tests cannot import
`server/src/adapters/mocks.ts` or run vitest there. Until the scaffold builds a server-like workspace, grade in this
repo with `scripts/grade.mjs`.
