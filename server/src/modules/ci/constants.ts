/** Export-to-CI constants (SPEC-04). */

/** The branch every export commits to. */
export const CI_BRANCH = 'devdigest/ci';

export const PR_TITLE = 'Add DevDigest CI review';
export const COMMIT_MESSAGE = 'Add DevDigest CI review';

/** Bundle file paths (relative to the repository root). */
export const DEVDIGEST_DIR = '.devdigest';
export const MANIFEST_DIR = `${DEVDIGEST_DIR}/agents`;
export const WORKFLOW_FILE = 'devdigest-review.yml';
export const WORKFLOW_PATH = `.github/workflows/${WORKFLOW_FILE}`;
export const RUNNER_PATH = `${DEVDIGEST_DIR}/runner/index.js`;
export const MEMORY_PATH = `${DEVDIGEST_DIR}/memory.jsonl`;

/** The runner script the workflow runs, and the artifact it uploads. */
export const RUNNER_COMMAND = `node ${RUNNER_PATH}`;
export const RESULT_FILE = 'devdigest-result.json';
export const ARTIFACT_NAME = 'devdigest-result';

export const ZIP_FILENAME = 'devdigest-ci.zip';

/** Result-artifact limits (NFR-3). Anything beyond them is an invalid result. */
export const ARTIFACT_MAX_BYTES = 1_048_576;
export const ARTIFACT_MAX_COUNT = 10_000;
export const ARTIFACT_MAX_COST_USD = 100;
export const ARTIFACT_MAX_DURATION_MS = 21_600_000;

/** Refresh lists the newest page of workflow runs per installation (Q2). */
export const WORKFLOW_RUNS_PER_PAGE = 100;

/** Refresh re-checks runs updated this long before the last sync (local vs GitHub clock skew). */
export const SYNC_SAFETY_MARGIN_MS = 10 * 60 * 1000;

/** Page sizes of the run lists. */
export const AGENT_RUNS_PAGE_SIZE = 20;
export const CI_RUNS_PAGE_SIZE = 50;

/** Stored in `agent_runs.error` for a CI run without a usable result. */
export const RUN_ERROR = {
  unavailable: 'result unavailable',
  invalid: 'invalid result',
} as const;

export const MSG = {
  /** Only `open_pr` is served by `POST /agents/:id/export-ci`. */
  filesViaZip: 'Use /export-ci/zip to download the files',
  syncFailed: 'Could not read the workflow runs',
} as const;
