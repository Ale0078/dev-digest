/** Per-document cap, tokens (NFR-6). Mirrored on the client in `lib/project-context.ts` — keep both in sync. */
export const MAX_DOC_TOKENS = 8_000;
/** Cap for the whole project-context block, counted on document text (spec Q1). Mirrored on the client. */
export const MAX_BLOCK_TOKENS = 24_000;
/** Documents returned by one list request. */
export const MAX_LIST_FILES = 2_000;
/** Largest readable document, bytes. Bigger → listed as not readable. */
export const MAX_DOC_BYTES = 1024 * 1024;
/** Prefix of the single Live Log line a run writes. */
export const LOG_PREFIX = 'project context:';
/** Concurrent file reads while listing. */
export const LIST_READ_CONCURRENCY = 16;
/** Token-cache entries kept before it is cleared. */
export const TOKEN_CACHE_MAX = 20_000;
export const DOC_TYPES = ['specs', 'docs', 'insights'] as const;
