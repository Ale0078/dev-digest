import { describe, it, expect } from 'vitest';
import type { EvalExpectation, Finding } from '@devdigest/shared';
import {
  aggregateRun,
  rangesOverlap,
  runStatus,
  scoreCase,
  type RunCaseOutcome,
} from '../src/modules/eval/scoring.js';
import { evalTaskLine } from '../src/modules/eval/helpers.js';
import { TASK_RULES } from '../src/modules/reviews/helpers.js';

// Covers: SPEC-03 AC-41, AC-46 … AC-57, AC-63, NFR-4 (pure scoring, no LLM, no clock).

const finding = (file: string, start: number, end: number, id = `${file}:${start}-${end}`): Finding => ({
  id,
  severity: 'WARNING',
  category: 'bug',
  title: 'a finding',
  file,
  start_line: start,
  end_line: end,
  rationale: 'because',
  confidence: 0.9,
});

const mustFind = (file: string, start: number, end: number): EvalExpectation => ({
  kind: 'must_find',
  file,
  start_line: start,
  end_line: end,
});
const mustNotFlag = (file: string, start: number, end: number): EvalExpectation => ({
  kind: 'must_not_flag',
  file,
  start_line: start,
  end_line: end,
});

/** A scored case outcome built through the real scoreCase. */
const scored = (
  exps: EvalExpectation[],
  grounded: Finding[],
  dropped = 0,
  costUsd: number | null = 0.01,
): RunCaseOutcome => {
  const score = scoreCase(exps, grounded, dropped);
  return { status: score.passed ? 'passed' : 'failed', score, costUsd };
};

describe('rangesOverlap', () => {
  it('treats bounds as inclusive', () => {
    // arrange / act
    const touching = rangesOverlap({ start_line: 10, end_line: 12 }, { start_line: 12, end_line: 15 });
    const apart = rangesOverlap({ start_line: 10, end_line: 12 }, { start_line: 13, end_line: 15 });
    // Expected: ranges that share one line overlap.
    expect(touching).toBe(true);
    // Expected: ranges one line apart do not overlap.
    expect(apart).toBe(false);
  });
});

describe('scoreCase', () => {
  it('finds a must_find on the same file with an overlapping range only (AC-46)', () => {
    // arrange
    const exps = [mustFind('a.ts', 10, 12)];
    // act
    const overlapping = scoreCase(exps, [finding('a.ts', 12, 15)], 0);
    const adjacent = scoreCase(exps, [finding('a.ts', 13, 15)], 0);
    const otherFile = scoreCase(exps, [finding('b.ts', 10, 12)], 0);
    // Expected: a finding sharing a line with the expectation counts as found.
    expect(overlapping.outcomes[0]?.outcome).toBe('found');
    // Expected: a finding next to, but not overlapping, the expected lines is missed.
    expect(adjacent.outcomes[0]?.outcome).toBe('missed');
    // Expected: the same lines in another file never match, because paths compare exactly.
    expect(otherFile.outcomes[0]?.outcome).toBe('missed');
  });

  it('marks a must_not_flag hit only when a finding overlaps it (AC-47)', () => {
    // arrange
    const exps = [mustNotFlag('a.ts', 5, 6)];
    // act
    const hit = scoreCase(exps, [finding('a.ts', 6, 8)], 0);
    const clear = scoreCase(exps, [finding('a.ts', 7, 8)], 0);
    // Expected: an overlapping finding is a false positive, so the expectation is hit.
    expect(hit.outcomes[0]?.outcome).toBe('hit');
    // Expected: a non-overlapping finding leaves the expectation not hit.
    expect(clear.outcomes[0]?.outcome).toBe('not_hit');
  });

  it('counts an expectation once however many findings overlap it (AC-48)', () => {
    // arrange
    const grounded = [finding('a.ts', 10, 11, 'f1'), finding('a.ts', 11, 12, 'f2'), finding('a.ts', 10, 12, 'f3')];
    // act
    const score = scoreCase([mustFind('a.ts', 10, 12)], grounded, 0);
    // Expected: three findings on one must_find give 1 found of 1, not 3.
    expect({ found: score.mustFindFound, total: score.mustFindTotal }).toEqual({ found: 1, total: 1 });
  });

  it('counts one finding for every expectation it overlaps', () => {
    // arrange
    const exps = [mustFind('a.ts', 10, 12), mustFind('a.ts', 12, 14)];
    // act
    const score = scoreCase(exps, [finding('a.ts', 11, 13)], 0);
    // Expected: a broad finding is found for both expectations it touches.
    expect(score.mustFindFound).toBe(2);
  });

  it('ignores dropped findings: only grounded findings can match (AC-49)', () => {
    // arrange: the finding on the expected lines was dropped in grounding, so it is not in `grounded`.
    const score = scoreCase([mustFind('a.ts', 10, 12)], [], 1);
    // Expected: a dropped finding on the expected lines leaves the must_find missed.
    expect(score.outcomes[0]?.outcome).toBe('missed');
  });

  it('counts findings that overlap no expectation as unlabeled and keeps them out of precision (AC-54)', () => {
    // arrange
    const exps = [mustFind('a.ts', 10, 12)];
    const grounded = [finding('a.ts', 10, 12), finding('a.ts', 40, 41)];
    // act
    const run = aggregateRun([scored(exps, grounded)]);
    // Expected: one grounded finding on unlabelled lines is counted as unlabeled.
    expect(run.metrics.unlabeled_findings).toBe(1);
    // Expected: an unlabeled finding leaves precision unchanged.
    expect(run.metrics.precision).toBe(1);
  });

  it('passes a case only when every must_find is found and no must_not_flag is hit (AC-55)', () => {
    // arrange
    const missed = scoreCase([mustFind('a.ts', 1, 2), mustFind('a.ts', 20, 21)], [finding('a.ts', 1, 2)], 0);
    const flagged = scoreCase([mustFind('a.ts', 1, 2), mustNotFlag('a.ts', 30, 31)], [finding('a.ts', 1, 2), finding('a.ts', 30, 30)], 0);
    const clean = scoreCase([mustFind('a.ts', 1, 2), mustNotFlag('a.ts', 30, 31)], [finding('a.ts', 1, 2)], 0);
    // Expected: a case with one missed must_find fails.
    expect(missed.passed).toBe(false);
    // Expected: a case with one hit must_not_flag fails.
    expect(flagged.passed).toBe(false);
    // Expected: all must_find found and no must_not_flag hit passes.
    expect(clean.passed).toBe(true);
  });

  it('reports returned = grounded + dropped (AC-52, AC-53 inputs)', () => {
    // arrange / act
    const score = scoreCase([mustFind('a.ts', 1, 1)], [finding('a.ts', 1, 1)], 2);
    // Expected: the engine returned the grounded finding plus the two it dropped.
    expect({ returned: score.returned, grounded: score.grounded }).toEqual({ returned: 3, grounded: 1 });
  });
});

describe('aggregateRun', () => {
  it('computes recall as found must_find over all must_find (AC-50)', () => {
    // arrange: 4 must_find expectations in one case, 3 found.
    const exps = [mustFind('a.ts', 1, 1), mustFind('a.ts', 2, 2), mustFind('a.ts', 3, 3), mustFind('a.ts', 4, 4)];
    const grounded = [finding('a.ts', 1, 1), finding('a.ts', 2, 2), finding('a.ts', 3, 3)];
    // act
    const { metrics } = aggregateRun([scored(exps, grounded)]);
    // Expected: 3 found of 4 gives a recall of 0.75.
    expect(metrics.recall).toBe(0.75);
  });

  it('lowers precision when a must_not_flag is hit (AC-51)', () => {
    // arrange
    const exps = [mustFind('a.ts', 1, 1)];
    const clean = aggregateRun([scored(exps, [finding('a.ts', 1, 1)])]);
    const withHit = aggregateRun([
      scored([...exps, mustNotFlag('a.ts', 9, 9)], [finding('a.ts', 1, 1), finding('a.ts', 9, 9)]),
    ]);
    // Expected: one found must_find and nothing hit gives precision 1.0.
    expect(clean.metrics.precision).toBe(1);
    // Expected: adding one hit must_not_flag lowers precision to 0.5.
    expect(withHit.metrics.precision).toBe(0.5);
  });

  it('computes the grounding pass rate and the invalid-citation count (AC-52, AC-53)', () => {
    // arrange: 8 grounded + 2 dropped = 10 returned.
    const grounded = Array.from({ length: 8 }, (_, i) => finding('a.ts', i + 1, i + 1));
    // act
    const { metrics } = aggregateRun([scored([mustFind('a.ts', 1, 1)], grounded, 2)]);
    // Expected: 8 grounded of 10 returned gives a grounding pass rate of 0.8.
    expect(metrics.grounding_pass_rate).toBe(0.8);
    // Expected: the two dropped findings are the invalid-citation count.
    expect(metrics.invalid_citations).toBe(2);
  });

  it('leaves errored cases out of every numerator and denominator (AC-56)', () => {
    // arrange
    const ok = scored([mustFind('a.ts', 1, 1)], [finding('a.ts', 1, 1)], 1);
    const errored: RunCaseOutcome = { status: 'error', costUsd: null };
    // act
    const without = aggregateRun([ok]);
    const withError = aggregateRun([ok, errored]);
    // Expected: an errored case does not change recall, precision, grounding or cost.
    expect({ ...withError.metrics, cases_total: 0 }).toEqual({ ...without.metrics, cases_total: 0 });
    // Expected: the errored case still counts in the snapshot total but not as scored.
    expect({ scored: withError.metrics.cases_scored, total: withError.metrics.cases_total }).toEqual({ scored: 1, total: 2 });
    // Expected: the run cost ignores the errored case.
    expect(withError.cost_usd).toBe(without.cost_usd);
  });

  it('returns null ratios on zero denominators (AC-57)', () => {
    // arrange: the agent returned no findings and the case has only a must_not_flag.
    const { metrics } = aggregateRun([scored([mustNotFlag('a.ts', 1, 1)], [])]);
    // Expected: no must_find means no recall, no found/hit means no precision, no findings means no grounding rate.
    expect({ r: metrics.recall, p: metrics.precision, g: metrics.grounding_pass_rate }).toEqual({
      r: null,
      p: null,
      g: null,
    });
  });

  it('stores an unknown cost when any scored case cost is unknown (AC-63)', () => {
    // arrange
    const exps = [mustFind('a.ts', 1, 1)];
    const known = aggregateRun([scored(exps, [], 0, 0.02), scored(exps, [], 0, 0.03)]);
    const unknown = aggregateRun([scored(exps, [], 0, 0.02), scored(exps, [], 0, null)]);
    // Expected: when every scored case has a cost, the run cost is their sum.
    expect(known.cost_usd).toBeCloseTo(0.05);
    // Expected: one unknown case cost makes the run cost unknown, never a partial sum.
    expect(unknown.cost_usd).toBeNull();
  });
});

describe('runStatus (AC-41)', () => {
  it('is done, partial or failed by how many cases errored', () => {
    // arrange / act
    const none = runStatus(['passed', 'failed']);
    const some = runStatus(['passed', 'error']);
    const all = runStatus(['error', 'error']);
    // Expected: no errored case ends the run as done.
    expect(none).toBe('done');
    // Expected: some errored and some scored ends it as partial.
    expect(some).toBe('partial');
    // Expected: every case errored ends it as failed.
    expect(all).toBe('failed');
  });
});

describe('evalTaskLine', () => {
  it('reuses the trusted review rules with the case PR title', () => {
    // arrange / act
    const line = evalTaskLine('Add retry');
    // Expected: the task names the case PR title.
    expect(line).toContain('"Add retry"');
    // Expected: the shared trusted rule sentence is present, so eval and live runs get the same rules.
    expect(line).toContain(TASK_RULES);
  });
});

describe('scoring speed (NFR-4)', () => {
  it('scores a 50-case x 20-expectation run in under 200 ms', () => {
    // arrange: 50 cases of 20 expectations, each with a few findings.
    const cases = Array.from({ length: 50 }, (_, c) => {
      const exps = Array.from({ length: 20 }, (_, i) =>
        i % 4 === 0 ? mustNotFlag(`f${c}.ts`, i * 10 + 1, i * 10 + 3) : mustFind(`f${c}.ts`, i * 10 + 1, i * 10 + 3),
      );
      const grounded = Array.from({ length: 12 }, (_, i) => finding(`f${c}.ts`, i * 10 + 2, i * 10 + 4));
      return { exps, grounded };
    });
    // act
    const t0 = performance.now();
    const run = aggregateRun(cases.map(({ exps, grounded }) => scored(exps, grounded, 1)));
    const ms = performance.now() - t0;
    console.log(`NFR-4: scored 50 cases x 20 expectations in ${ms.toFixed(2)} ms`);
    // Expected: the scoring finishes well inside the 200 ms budget, with no model call.
    expect(ms).toBeLessThan(200);
    // Expected: every case was scored.
    expect(run.metrics.cases_scored).toBe(50);
  });
});
