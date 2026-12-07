/** Prior-PRs block limits (GitHub-backed; see `PriorPrsService`). */
export const MAX_PRIOR_PRS = 10;
/** Changed files sent to the history query (one `history(path:)` alias each). */
export const MAX_HISTORY_FILES = 10;
export const HISTORY_COMMITS_PER_FILE = 10;
/** In-memory cache of successful prior-PR lookups. */
export const PRIOR_PRS_TTL_MS = 600_000;
export const PRIOR_PRS_CACHE_MAX = 200;
