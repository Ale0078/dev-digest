---
name: unit-testing
description: "Rules for plain DevDigest Vitest unit tests (*.test.ts) in server/test, reviewer-core/test, mcp/test and client/src non-component modules: a fixed clock, cleanup after every test, fakes only at I/O boundaries, the LLM only through a fake provider (MockLLMProvider), no snapshots of dynamic output, and an expected-behaviour comment before every assertion. Use when writing, fixing or reviewing such a test. Not for *.it.test.ts against Postgres, React component tests (*.test.tsx, see react-testing-library), or e2e flows."
metadata:
  version: "1.0.0"
---

# Unit testing (`*.test.ts`)

Six rules for hermetic Vitest unit tests. They hold in every package (`server/`, `reviewer-core/`, `mcp/`,
`client/src/lib/**`). Where to put a test, which seam to pick and how much to test is in `TESTING.md`; this skill
only says how one test file must behave.

**Out of scope:** `*.it.test.ts` (real Postgres via `server/test/helpers/pg.ts`), component and hook tests in
`*.test.tsx` (`react-testing-library`), `e2e/**`.

## 1. Fixed clock

A test never depends on the real current time.

- If the unit takes the time as input, pass a constant. This is the preferred seam
  (`server/test/pulls-status.test.ts`):
  ```ts
  const now = Date.UTC(2026, 5, 11);
  deriveReviewStatus({ ..., updatedAt: new Date(now - DAY), now });
  ```
- If the unit reads `Date.now()` / `new Date()` itself, freeze it, and fake only `Date` so timers keep working:
  ```ts
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-11T00:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());
  ```
- Build expected timestamps from the same constant, never from a second `Date.now()` call.
- Always use UTC literals (`Date.UTC`, `...Z`). A local-time literal passes on one machine and fails in CI.

## 2. Clean up after every test

Every test leaves the process as it found it, and runs the same alone, first, or last. No package's
`vitest.config.ts` sets `restoreMocks` or `unstubEnvs`, so the cleanup is the test file's job.

| You used | Undo it in `afterEach` |
|---|---|
| `vi.spyOn`, `vi.fn` with an implementation | `vi.restoreAllMocks()` |
| `vi.stubEnv` / `vi.stubGlobal` (e.g. `fetch`) | `vi.unstubAllEnvs()` / `vi.unstubAllGlobals()` |
| `vi.useFakeTimers` | `vi.useRealTimers()` |
| `buildApp(...)` | `await app.close()` |
| `mkdtemp` temp dir | `await rm(dir, { recursive: true, force: true })` |
| a spawned child process (`mcp/test/stdio.test.ts`) | kill it and await its exit |

- Prefer `afterEach` over a cleanup line at the end of the test body: that line never runs when an assertion
  fails first. If a resource lives inside one test, use `try { … } finally { await app.close(); }`.
- Never assign to `process.env.X` directly; use `vi.stubEnv`.
- No state shared between tests through module-level `let`. Create fakes and fixtures fresh per test
  (a factory function or `beforeEach`). Constant, frozen fixtures at module level are fine.

## 3. Fake only the I/O boundaries

Fake what leaves the process: LLM, GitHub, git, network (`fetch`), filesystem, child processes, clock. Run
everything else for real: the unit under test, its pure helpers, zod contracts, prompt assembly, grounding.

- Inject fakes through the seam the code already has: a constructor or function parameter, `ContainerOverrides`
  for `buildApp`, a `DevDigestPort` in `mcp/`. Use the ready-made fakes in `server/src/adapters/mocks.ts`
  (`MockLLMProvider`, `MockGitHubClient`, `MockGitClient`, `MockEmbedder`, `MockCodeIndex`, …) before writing a
  new one.
- `vi.mock('<module>')` is a last resort, for an I/O module the code imports directly with no injection seam.
  Never `vi.mock` or `vi.spyOn` the unit under test or a module of our own business logic.
- No real network, keys, or Postgres in a `*.test.ts`. A test that needs the DB is an `*.it.test.ts`.
- Fakes act like the real adapter: same interface (`implements LLMProvider`), same error type on failure. A fake
  that returns shapes the real adapter never returns proves nothing.

## 4. The LLM only through a fake provider

- Use `MockLLMProvider` from `server/src/adapters/mocks.ts` (reviewer-core imports it as
  `../../server/src/adapters/mocks.js`):
  ```ts
  const llm = new MockLLMProvider('openai', { structured: fixture });
  // multi-call flows: { structuredBySchema: { ConventionFileSelection: a, ConventionExtraction: b } }
  ```
- The fixture must pass the request's zod schema: `completeStructured` throws
  `MockLLMProvider fixture failed schema` otherwise. Build it from the contract types, not by copying a real
  model response.
- Assert what was sent through `llm.calls` (method, model, `schemaName`, prompt parts), not only what came back.
- For failure paths (timeout, invalid JSON, provider error) write a small inline fake that `implements LLMProvider`
  and throws or returns the bad case. Don't patch `MockLLMProvider` for one test.
- Never call a real provider, and never read an API key, even behind a skip flag.

## 5. No snapshots of dynamic output

Never `toMatchSnapshot` / `toMatchInlineSnapshot` on output that holds timestamps, ids, UUIDs, ordering from a
`Set`/`Map`/DB, LLM text, token counts, costs, durations, or absolute paths. Assert the fields that carry the
behaviour:

```ts
// Expected: one grounded finding on the line the model pointed at.
expect(review.findings).toHaveLength(1);
// Expected: the finding keeps the model's file and line.
expect(review.findings[0]).toMatchObject({ file: 'src/a.ts', line: 12 });
```

- Use `toMatchObject` / `expect.objectContaining` to ignore incidental fields, and `expect.any(String)` for an id
  whose value does not matter.
- Pinning an exact string is fine when the output is deterministic by design and the string *is* the contract
  (e.g. `renderSkillBlock` in `reviewer-core/test/skills.test.ts`). Write it as a literal `toBe`, not a snapshot.

## 6. An expected-behaviour comment before every assertion

Every `expect(...)` has a comment right above it that says, in plain words, the behaviour it checks and,
when it is not obvious, why that behaviour is right. Use the form `// Expected: …`.

```ts
// Expected: a PR whose head SHA was already reviewed counts as reviewed, not stale.
expect(status).toBe('reviewed');
```

- The comment states the behaviour, not the code: `// Expected: the run is marked failed when the model times out`,
  not `// Expected: status equals "failed"`.
- One comment per assertion. If two `expect`s need the same comment, they check one fact: merge them
  (`toMatchObject`, `toEqual` on a slice) or write two different comments.
- Assertions inside a helper (`expectGrounded(review)`) get the comment at the helper's call site and inside the
  helper.

## Checklist before you finish a `*.test.ts`

- [ ] No real time: a constant `now` or `vi.setSystemTime`, UTC literals.
- [ ] Every spy, stub, fake timer, app, temp dir and child process is undone in `afterEach` or `finally`.
- [ ] Fakes only at I/O boundaries, injected through an existing seam; the unit under test is real.
- [ ] LLM through `MockLLMProvider` (or an inline `LLMProvider` fake for failure cases); calls asserted.
- [ ] No snapshot of dynamic output.
- [ ] A `// Expected: …` comment above every `expect`.
- [ ] The file passes alone: `pnpm exec vitest run <file>` (server, client) or `npx vitest run <file>`
      (reviewer-core, mcp).
