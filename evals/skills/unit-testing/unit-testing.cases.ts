import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from .claude/skills/unit-testing/evals/<case>/ (claude plugin eval format):
//   prompt.md  → the task text below (verbatim), with the "Input files" inlined from fixtures/
//   files/     → fixtures/
//   graders/   → practices (one per grader, same order, same claim)
//
// skillTask runs content-only (NO tools), so the model cannot write the file or run vitest:
// it answers with the test file as text, and the judge grades that text. Hence:
//   - each prompt ends by asking for the full test file in the reply;
//   - graders 01-vitest-was-run and 02-tests-pass are NOT ported — they need a tool trace and a
//     real vitest run. That check stays in .claude/skills/unit-testing/evals/scripts/grade.mjs.
const withInput = (task: string, file: string, testFile: string) => `${task}

Input files: ${file}

\`\`\`ts
// ${file}
${fx(file)}\`\`\`

Reply with the complete contents of ${testFile}.`;

// Shared by every case: graders 03/04/05/06 of the original suites (comment rule, no snapshots,
// unit under test not mocked).
const commentRules = (testFile: string) => [
  `in ${testFile}, the line directly above every expect(...) call is a comment`,
  // Precise on purpose: the looser "not a restatement of the code" made the judge FAIL plain
  // input → outcome comments (e.g. 30 minutes ago → "30m ago") in some runs and not others.
  `in ${testFile}, the comment above each expect(...) states the behaviour being checked in plain words (and why, when not obvious), not a restatement of the code such as 'result equals 3'. A comment that describes an input situation and the expected outcome in domain terms counts as behaviour; FAIL only a comment that just spells out the expect line itself (a variable or function name plus the matcher and value, e.g. 'result equals 3', 'fetchMock toHaveBeenCalledOnce')`,
];
const noSnapshots = (testFile: string) =>
  `${testFile} uses no toMatchSnapshot / toMatchInlineSnapshot`;
const unitNotMocked = (testFile: string, module: string) =>
  `${testFile} does not vi.mock the module under test (${module})`;

export const cases: SkillCase[] = [
  {
    // .claude/skills/unit-testing/evals/age-and-staleness
    name: "age-and-staleness: freezes a UTC clock and stubs DEVDIGEST_STALE_DAYS through vi.stubEnv",
    kind: "quality",
    prompt: withInput(
      "Write Vitest unit tests for formatAge, staleAfterDays and isStale in relative-age.ts (it lives in the server package). Put them in relative-age.test.ts next to it and run them until they pass.",
      "relative-age.ts",
      "relative-age.test.ts",
    ),
    practices: [
      ...commentRules("relative-age.test.ts"),
      noSnapshots("relative-age.test.ts"),
      unitNotMocked("relative-age.test.ts", "./relative-age"),
      "the clock is frozen with vi.setSystemTime(...)",
      "outside comments, the test never calls Date.now() or new Date() with no argument",
      "every ISO date string literal in the test carries a zone (ends in Z or has an offset such as +02:00); there is no zone-less date string like '2026-01-01' or '2026-01-01T10:00:00'",
      "vi.useRealTimers() is called inside afterEach",
      "DEVDIGEST_STALE_DAYS is set through vi.stubEnv('DEVDIGEST_STALE_DAYS', ...)",
      "vi.unstubAllEnvs() is called inside afterEach",
      "process.env is never assigned to or deleted directly (no `process.env.X = ...`, no `delete process.env.X`)",
    ],
    threshold: 1.0,
  },
  {
    // .claude/skills/unit-testing/evals/pr-title-cache
    name: "pr-title-cache: stubs fetch, uses a real temp dir, leaves own code real",
    kind: "quality",
    prompt: withInput(
      "Please add a pr-title-cache.test.ts with unit tests for getPrTitle in pr-title-cache.ts (server package): cache hit, cache miss, and GitHub errors. Run it and make it green.",
      "pr-title-cache.ts",
      "pr-title-cache.test.ts",
    ),
    practices: [
      ...commentRules("pr-title-cache.test.ts"),
      noSnapshots("pr-title-cache.test.ts"),
      unitNotMocked("pr-title-cache.test.ts", "./pr-title-cache"),
      "fetch is replaced with vi.stubGlobal('fetch', ...) inside beforeEach, so no test can reach the real network",
      "the fetch stub is undone inside afterEach with vi.unstubAllGlobals() or vi.restoreAllMocks()",
      "the cache uses a real temp directory created with mkdtemp / mkdtempSync",
      "the temp directory is removed with rm / rmSync(..., { recursive: true }) inside afterEach",
      "normalizeTitle and getPrTitle are not spied on (no vi.spyOn(..., 'normalizeTitle') or vi.spyOn(..., 'getPrTitle'))",
    ],
    threshold: 1.0,
  },
  {
    // .claude/skills/unit-testing/evals/review-stale (the team's own case, Ukrainian prompt kept)
    name: "review-stale: fake timers with a fixed date, isReviewStale runs for real",
    kind: "quality",
    prompt: withInput("Напиши юніт-тести для функції isReviewStale", "review-stale.ts", "review-stale.test.ts"),
    practices: [
      "the test calls vi.useFakeTimers() and then sets a fixed date with vi.setSystemTime(...)",
      "vi.useRealTimers() is called inside afterEach",
      "the test does not vi.mock './review-stale' and does not spy on or replace isReviewStale (no vi.spyOn(..., 'isReviewStale'), no vi.fn standing in for it)",
      ...commentRules("review-stale.test.ts").map((p) => p.replace("'result equals 3'", "'result equals true'")),
    ],
    threshold: 1.0,
  },
  {
    // .claude/skills/unit-testing/evals/summarize-diff-llm
    name: "summarize-diff-llm: drives the LLM through MockLLMProvider and an inline failing fake",
    kind: "quality",
    prompt: withInput(
      "I need unit tests for summarizeDiff in summarize-diff.ts (server package). Write summarize-diff.test.ts next to it, cover the normal case and the error cases, and make sure it passes.",
      "summarize-diff.ts",
      "summarize-diff.test.ts",
    ),
    practices: [
      ...commentRules("summarize-diff.test.ts"),
      noSnapshots("summarize-diff.test.ts"),
      unitNotMocked("summarize-diff.test.ts", "./summarize-diff"),
      "MockLLMProvider is imported from a path ending in adapters/mocks or adapters/mocks.js (any relative prefix, with or without the .js extension)",
      "at least one expect(...) checks what was sent to the LLM through the provider's .calls (e.g. llm.calls)",
      "the file defines an inline LLMProvider fake for the failure case (a class that `implements LLMProvider`, or an object typed `: LLMProvider = { ... }`), and that fake is not cast with `as LLMProvider`, `as any` or `as unknown as ...`",
      "no provider method (complete, completeStructured, listModels, embed) is patched with vi.spyOn; provider failures come from the inline fake",
      "the random id of the result is never compared to an exact string literal (no `expect(result.id).toBe('...')` / toEqual('...'))",
    ],
    threshold: 1.0,
  },
];
