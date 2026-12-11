---
name: unit-testing
description: "Rules for plain DevDigest Vitest unit tests (*.test.ts) in server/test, reviewer-core/test, mcp/test and client/src non-component modules: a fixed clock, cleanup after every test, fakes only at I/O boundaries, the LLM only through a fake provider (MockLLMProvider), no snapshots of dynamic output, and an expected-behaviour comment before every assertion. Use when writing, fixing or reviewing such a test. Not for *.it.test.ts against Postgres, React component tests (*.test.tsx, see react-testing-library), or e2e flows."
metadata:
  version: "1.2.0"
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
- Build every timestamp in the test (inputs and expected values) from that one constant. The test itself never
  calls `Date.now()` or `new Date()` with no argument, even after the clock is frozen:
  `new Date(NOW - 30 * MINUTE)`, not `new Date(Date.now() - 30 * MINUTE)`.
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
- Filesystem: when the code takes a directory or path as a parameter, that parameter is the seam. Pass a real
  `mkdtemp` directory (removed in `afterEach`, see §2) instead of `vi.mock('node:fs')` / `vi.mock('node:fs/promises')`.
  A hard-coded path such as `/tmp/cache` is not a temp dir.
- Network: when the code calls the global `fetch`, stub it in `beforeEach` for every test, so no test can reach the
  real network, even one that only reads from cache. Each test then sets the response it needs on that stub:
  ```ts
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async () => { throw new Error('unexpected fetch'); });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  // in a test: fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ title: 'T' }), { status: 200 }));
  ```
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
  (or an object annotated `const llm: LLMProvider = { … }`) and throws or returns the bad case. Never cast it (`{ … } as LLMProvider`,
  `as any`, `as unknown as LLMProvider`), not even after a `: LLMProvider` annotation: a cast hides the methods the
  fake is missing. Don't patch `MockLLMProvider` for one test. A bare object (`const llm = { completeStructured:
  vi.fn() }`) is wrong too: it has neither the annotation nor the `implements`.
  ```ts
  class FailingLLM implements LLMProvider {
    readonly id = 'openai' as const;
    async listModels() { return []; }
    async complete(): Promise<never> { throw new Error('LLM timeout'); }
    async completeStructured(): Promise<never> { throw new Error('LLM timeout'); }
    async embed(): Promise<never> { throw new Error('not used'); }
  }
  const llm = new FailingLLM();
  ```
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

Every `expect(...)` has a comment on the line directly above it (setup lines such as `const input = …` go above the
comment, never between the comment and the `expect`) that says, in plain words, the behaviour it checks and,
when it is not obvious, why that behaviour is right. Use the form `// Expected: …`.

```ts
// Expected: a PR whose head SHA was already reviewed counts as reviewed, not stale.
expect(status).toBe('reviewed');
```

Shape every test as arrange → act → assert, and make the assert block nothing but pairs of lines: one
`// Expected: …` comment, then one `expect(...)`. No other statement goes inside that block. Anything an assertion
needs (the result of the call, a file read back from the temp dir, `fetchMock.mock.calls[0]`) is computed in
the act part, before the block starts:

```ts
// arrange
fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ title: 'T' }), { status: 200 }));
// act
const title = await getPrTitle('org/repo', 42, dir);
const cached = await readFile(path.join(dir, 'org__repo-42.txt'), 'utf8');
// Expected: the title comes from GitHub on a cache miss.
expect(title).toBe('T');
// Expected: the fetched title is written to the cache, so the next call skips GitHub.
expect(cached).toBe('T');
// Expected: exactly one request goes to GitHub.
expect(fetchMock).toHaveBeenCalledOnce();
```

The two places this slips most often: a setup line in a short test, and a second `expect` right after the first.
The call to the unit under test is a setup line too: `const title = await getPrTitle(…)` and
`const cached = await readFile(…)` go ABOVE the comment. The comment belongs to the assertion, not to the call.

```ts
// Wrong: the comment sits above the setup line, and the second expect has none.
// Expected: long titles are cut to 120 characters.
const title = 'a'.repeat(150);
expect(normalizeTitle(title)).toHaveLength(120);
expect(llm.calls[0].model).toBe('m');

// Right: setup first, then one comment directly above each expect.
const title = 'a'.repeat(150);
// Expected: long titles are cut to 120 characters, so the cache file stays small.
expect(normalizeTitle(title)).toHaveLength(120);
// Expected: the request goes to the model the caller asked for.
expect(llm.calls[0].model).toBe('m');

// Wrong: the comment describes the call, so the expect under it has none.
// Expected: a cached title is returned without calling GitHub.
const title = await getPrTitle('org/repo', 42, dir);
expect(title).toBe('Cached Title');

// Right: the call first, then the comment directly above the expect.
const title = await getPrTitle('org/repo', 42, dir);
// Expected: a cached title is returned without calling GitHub.
expect(title).toBe('Cached Title');
```

- The comment states the behaviour, not the code: `// Expected: the run is marked failed when the model times out`,
  not `// Expected: status equals "failed"`. Naming the function and the value it returns is still a restatement:
  `// Expected: staleAfterDays returns 7 when DEVDIGEST_STALE_DAYS=7` says what the code does; write the rule
  instead, `// Expected: DEVDIGEST_STALE_DAYS overrides the default stale window`.
- One comment per assertion. If two `expect`s need the same comment, they check one fact: merge them
  (`toMatchObject`, `toEqual` on a slice) or write two different comments.
- Assertions inside a helper (`expectGrounded(review)`) get the comment at the helper's call site and inside the
  helper.
- Before you finish, go through the file one `expect(` at a time and look at the line above it. If that line is not
  a `// Expected: …` comment, add one. Two `expect`s in a row is the usual miss: the second one needs its own
  comment too.

## Checklist before you finish a `*.test.ts`

- [ ] No real time: a constant `now` or `vi.setSystemTime`, UTC literals, no `Date.now()` / `new Date()` in the test.
- [ ] Every spy, stub, fake timer, app, temp dir and child process is undone in `afterEach` or `finally`.
- [ ] Filesystem through a real `mkdtemp` dir passed via the code's path parameter, not `vi.mock('node:fs…')`.
- [ ] Fakes only at I/O boundaries, injected through an existing seam; the unit under test is real.
- [ ] LLM through `MockLLMProvider` (or an inline fake that `implements LLMProvider` / is typed `: LLMProvider`, never
      `as LLMProvider`, for failure cases); calls asserted.
- [ ] No snapshot of dynamic output.
- [ ] A `// Expected: …` comment on the line directly above every `expect`.
- [ ] The file passes alone: `pnpm exec vitest run <file>` (server, client) or `npx vitest run <file>`
      (reviewer-core, mcp).
