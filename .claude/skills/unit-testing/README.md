# unit-testing skill

## Motivation

The `test-writer` agent mixed process (which seam, which commands, report format) with the rules for how a single
unit test file must behave. This skill holds only those rules for plain `*.test.ts` files, so the agent, the
`implementer` and reviewers can load them on demand. Placement, seams and "how much to test" stay in `TESTING.md`;
React component tests stay in `react-testing-library`.

## Changelog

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
