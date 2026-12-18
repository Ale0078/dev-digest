import type { CiFailOn } from '@devdigest/shared';

/**
 * CI verdict and blocker count, decided from the finding counts of the result
 * artifact and the exported gate (AC-64). Mirrors reviewer-core's
 * `gateTriggered` / `countBlockers` (rank map below); `test/ci-domain.test.ts`
 * pins the parity so the two cannot drift.
 */

export interface SeverityCounts {
  critical: number;
  warning: number;
  suggestion: number;
}

/** Severity rank (higher = worse) and the minimum rank that trips each gate. */
const RANK = { critical: 3, warning: 2, suggestion: 1 } as const;
const MIN_RANK: Record<CiFailOn, number> = {
  never: Number.POSITIVE_INFINITY,
  critical: 3,
  warning: 2,
  any: 1,
};

/** How many findings trip the gate under `failOn`. */
export function ciBlockers(counts: SeverityCounts, failOn: CiFailOn): number {
  const min = MIN_RANK[failOn];
  let n = 0;
  if (RANK.critical >= min) n += counts.critical;
  if (RANK.warning >= min) n += counts.warning;
  if (RANK.suggestion >= min) n += counts.suggestion;
  return n;
}

export function ciVerdict(counts: SeverityCounts, failOn: CiFailOn): 'request_changes' | 'comment' {
  return ciBlockers(counts, failOn) > 0 ? 'request_changes' : 'comment';
}
