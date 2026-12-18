import type { EvalExpectation, EvalExpectationOutcome, EvalMetrics, EvalRunStatus, Finding } from '@devdigest/shared';

/**
 * Pure scoring for eval runs (SPEC-03, no LLM). A finding matches an
 * expectation when it names the same file (exact string) and its line range
 * overlaps the expectation's range (inclusive bounds).
 */

export interface LineRange {
  start_line: number;
  end_line: number;
}

/** Inclusive overlap of two line ranges. */
export function rangesOverlap(a: LineRange, b: LineRange): boolean {
  return a.start_line <= b.end_line && b.start_line <= a.end_line;
}

function matches(exp: EvalExpectation, f: Finding): boolean {
  return exp.file === f.file && rangesOverlap(exp, f);
}

export interface CaseScore {
  outcomes: EvalExpectationOutcome[];
  mustFindTotal: number;
  mustFindFound: number;
  mustNotFlagHit: number;
  /** Grounded findings that overlap no expectation of the case. */
  unlabeled: number;
  /** Findings the engine returned before grounding (grounded + dropped). */
  returned: number;
  grounded: number;
  passed: boolean;
}

/**
 * Score one case from its GROUNDED findings. `droppedCount` is the number of
 * findings the engine dropped in grounding; dropped findings never match.
 * Each expectation counts once however many findings overlap it; one finding
 * may count for several expectations.
 */
export function scoreCase(
  expectations: EvalExpectation[],
  grounded: Finding[],
  droppedCount: number,
): CaseScore {
  let mustFindTotal = 0;
  let mustFindFound = 0;
  let mustNotFlagHit = 0;
  const outcomes: EvalExpectationOutcome[] = expectations.map((exp) => {
    const overlapped = grounded.some((f) => matches(exp, f));
    if (exp.kind === 'must_find') {
      mustFindTotal += 1;
      if (overlapped) mustFindFound += 1;
      return { ...exp, outcome: overlapped ? 'found' : 'missed' };
    }
    if (overlapped) mustNotFlagHit += 1;
    return { ...exp, outcome: overlapped ? 'hit' : 'not_hit' };
  });
  const unlabeled = grounded.filter((f) => !expectations.some((exp) => matches(exp, f))).length;
  return {
    outcomes,
    mustFindTotal,
    mustFindFound,
    mustNotFlagHit,
    unlabeled,
    returned: grounded.length + droppedCount,
    grounded: grounded.length,
    passed: mustFindFound === mustFindTotal && mustNotFlagHit === 0,
  };
}

/** What `aggregateRun` needs from one case of the run. */
export interface RunCaseOutcome {
  status: 'passed' | 'failed' | 'error';
  /** Present for scored (non-error) cases. */
  score?: CaseScore;
  costUsd: number | null;
}

function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

/**
 * Micro-average over the SCORED cases only (errored cases leave every
 * numerator and denominator). Ratios with a zero denominator are null; the run
 * cost is null when any scored case's cost is unknown.
 */
export function aggregateRun(cases: RunCaseOutcome[]): { metrics: EvalMetrics; cost_usd: number | null } {
  const scored = cases.filter((c) => c.status !== 'error' && c.score);
  let found = 0;
  let mustFind = 0;
  let hit = 0;
  let grounded = 0;
  let returned = 0;
  let unlabeled = 0;
  let passed = 0;
  let cost: number | null = 0;
  for (const c of scored) {
    const s = c.score!;
    found += s.mustFindFound;
    mustFind += s.mustFindTotal;
    hit += s.mustNotFlagHit;
    grounded += s.grounded;
    returned += s.returned;
    unlabeled += s.unlabeled;
    if (c.status === 'passed') passed += 1;
    cost = cost === null || c.costUsd === null ? null : cost + c.costUsd;
  }
  return {
    metrics: {
      recall: ratio(found, mustFind),
      precision: ratio(found, found + hit),
      grounding_pass_rate: ratio(grounded, returned),
      invalid_citations: returned - grounded,
      unlabeled_findings: unlabeled,
      cases_passed: passed,
      cases_scored: scored.length,
      cases_total: cases.length,
    },
    cost_usd: scored.length === 0 ? null : cost,
  };
}

/** AC-41: done when no case errored, partial when some did, failed when all did. */
export function runStatus(statuses: ('passed' | 'failed' | 'error')[]): Exclude<EvalRunStatus, 'running'> {
  const errored = statuses.filter((s) => s === 'error').length;
  if (errored === 0) return 'done';
  return errored === statuses.length ? 'failed' : 'partial';
}
