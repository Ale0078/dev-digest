/** Eval module constants (SPEC-03). */

/** Upper bound for a case's stored diff text (AC-22). */
export const MAX_CASE_DIFF_BYTES = 500 * 1024;

/** How many recent runs the dashboard lists (AC-75). */
export const RECENT_RUNS_LIMIT = 20;

/** User-facing error messages. The client shows these as the server sent them. */
export const MSG = {
  /** AC-7 */
  fileNotInStoredDiff: "This finding's file is not in the stored diff",
  /** AC-10 */
  findingWithoutAgent: 'Findings without an agent cannot become eval cases',
  /** Q4 — the review has an agent id but the agent no longer exists. */
  agentGone: 'Findings without an agent cannot become eval cases',
  /** AC-2 (server side of the client hint) */
  findingUndecided: 'Accept or dismiss the finding first',
  /** AC-9 */
  caseExists: 'This finding already has an eval case',
  /** AC-22 */
  diffTooLarge: `The diff is larger than ${MAX_CASE_DIFF_BYTES / 1024} KB`,
  diffNotParsable: 'The text is not a unified diff',
  /** AC-33 */
  noConfirmedCases: 'No confirmed eval cases',
  /** AC-35 */
  runInProgress: 'An eval run of this agent is already in progress',
  /** AC-16 */
  expectationFileNotInDiff: (file: string) => `Expectation file "${file}" is not in the case's input diff`,
  /** AC-42 */
  noApiKey: (provider: string) => `No API key for ${provider}. Add it in Settings → API Keys.`,
} as const;
