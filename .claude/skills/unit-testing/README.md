# unit-testing skill

## Motivation

The `test-writer` agent mixed process (which seam, which commands, report format) with the rules for how a single
unit test file must behave. This skill holds only those rules for plain `*.test.ts` files, so the agent, the
`implementer` and reviewers can load them on demand. Placement, seams and "how much to test" stay in `TESTING.md`;
React component tests stay in `react-testing-library`.

## Changelog

- **1.2.0** (2026-12-12): from the fourth `evals/skills/unit-testing` run (3 of 4 cases failed). §3: stub `fetch`
  with `vi.stubGlobal` in `beforeEach` (the run did not). §4: a code example of an inline `implements LLMProvider`
  fake, and a bare untyped object named as wrong (the run wrote `const llm = { completeStructured: vi.fn() }`).
  §6: a final pass over every `expect(` (a second consecutive `expect` still had no comment).
  §6 also names "function returns value" comments as restatements (`staleAfterDays returns 7 when …`).
  §6 adds a wrong/right example where the setup line is the call under test (`const title = await getPrTitle(…)`).
  §6 asks for an arrange → act → assert shape whose assert block is only comment/`expect` pairs.
- **1.1.2** (2026-12-11): §4 forbids any cast on the inline LLM fake (`as any`, `as unknown as …`); the third eval
  run produced `const llm: LLMProvider = { … } as any`.
- **1.1.1** (2026-12-11): §6 gets a wrong/right example (setup line between comment and `expect`, a second
  `expect` with no comment). Both slips repeated in the second eval run after 1.1.0.
- **1.1.0** (2026-12-11): from the first `evals/skills/unit-testing` run (3 of 4 cases failed). §1: no
  `Date.now()` / `new Date()` in the test even with a frozen clock. §3: filesystem through a real `mkdtemp` dir via
  the path parameter, not `vi.mock('node:fs…')`. §4: inline LLM fake must `implements LLMProvider` or be typed
  `: LLMProvider`, never `as LLMProvider`. §6: the comment sits on the line directly above the `expect`.
  Checklist updated to match.
- **1.0.0** (2026-12-11): first version. Six rules: fixed clock, cleanup after every test, fakes only at I/O
  boundaries, LLM through `MockLLMProvider`, no snapshots of dynamic output, `// Expected: …` comment before every
  assertion.

## Sources

### Repository

- `TESTING.md`: hermetic by default, mock the outside world via `server/src/adapters/mocks.ts`, `*.it.test.ts` split.
- `.claude/agents/test-writer.md`: hard rules "mock only the outside world", "no snapshot tests", "restore mocks
  between tests".
- `server/src/adapters/mocks.ts`: `MockLLMProvider` (`structured`, `structuredBySchema`, `calls`, schema check).
- `server/test/pulls-status.test.ts`: constant `now` passed into the unit (preferred clock seam).
- `server/test/routes-smoke.test.ts`: `buildApp` + `app.close()`.
- `reviewer-core/test/run.test.ts`, `reviewer-core/test/skills.test.ts`: fake LLM in reviewer-core, exact-string pin.
- `server/vitest.config.ts`, `client/vitest.config.ts`, `reviewer-core/vitest.config.ts`, `mcp/vitest.config.ts`:
  none sets `restoreMocks` / `unstubEnvs`, so cleanup is explicit.

### External

- [Vitest — `vi` API (fake timers, `setSystemTime`, `stubEnv`, `stubGlobal`, `restoreAllMocks`)](https://vitest.dev/api/vi.html)
- [Vitest — Mocking guide (dates, timers, globals, modules)](https://vitest.dev/guide/mocking.html)
- [Vitest — Snapshot guide](https://vitest.dev/guide/snapshot.html)
- [Vitest — config `restoreMocks` / `unstubEnvs` / `unstubGlobals`](https://vitest.dev/config/)
