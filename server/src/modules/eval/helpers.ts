import type { EvalExpectation, EvalExpectationKind, Finding, UnifiedDiff } from '@devdigest/shared';
import { TASK_RULES } from '../reviews/helpers.js';
import { MAX_CASE_DIFF_BYTES, MSG } from './constants.js';

/** Pure helpers for the eval module (no I/O). */

/** Per-case task line: a trusted rule sentence plus the (case) PR title. */
export function evalTaskLine(prTitle: string): string {
  return `Review pull request "${prTitle}". ${TASK_RULES}`;
}

/** Paths of the files in a parsed diff. */
export function diffFiles(diff: UnifiedDiff): Set<string> {
  return new Set(diff.files.map((f) => f.path));
}

/** AC-22: null when the text is an acceptable diff, else the 422 reason. */
export function checkDiffText(text: string, parseDiff: (text: string) => UnifiedDiff): string | null {
  if (Buffer.byteLength(text, 'utf8') > MAX_CASE_DIFF_BYTES) return MSG.diffTooLarge;
  if (parseDiff(text).files.length === 0) return MSG.diffNotParsable;
  return null;
}

/** Expectation shown for a finding turned into a case (display fields copied, P4). */
export function expectationFromFinding(
  f: Pick<Finding, 'file' | 'start_line' | 'end_line' | 'severity' | 'category' | 'title'>,
  kind: EvalExpectationKind,
): EvalExpectation {
  return {
    kind,
    file: f.file,
    start_line: f.start_line,
    end_line: f.end_line,
    severity: f.severity,
    category: f.category,
    title: f.title,
  };
}

/** Accepted -> a must_find case; dismissed -> a must_not_flag draft; undecided -> null. */
export function kindForDecision(
  acceptedAt: Date | null,
  dismissedAt: Date | null,
): EvalExpectationKind | null {
  if (acceptedAt) return 'must_find';
  if (dismissedAt) return 'must_not_flag';
  return null;
}
