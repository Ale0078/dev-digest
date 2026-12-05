import { eq } from 'drizzle-orm';
import type { Db } from './client.js';
import * as t from './schema.js';
import { INDEXER_VERSION } from '../modules/repo-intel/constants.js';

/** Index sha the demo caller line numbers "belong to" (used for GitHub links). */
export const BLAST_DEMO_INDEXED_SHA = '9f8e7d6c5b4a';

const DECL = 'src/middleware/ratelimit.ts';
const ITEMS = 'src/api/public/items.ts';
const HEALTH = 'src/api/public/health.ts';
const SERVER = 'src/server.ts';
const RESET = 'src/jobs/reset-buckets.ts';

/**
 * Demo repo-intel rows for `acme/payments-api` (no clone), so PR #482's Blast
 * Radius block has real data: 2 symbols declared in `ratelimit.ts`, 5 callers,
 * 2 HTTP endpoints, 1 cron.
 *
 * Insert-only (dev.sh re-seeds on every start): guarded by "no repo_index_state
 * row yet". `file_rank` covers ONLY the caller files; adding rank rows for the
 * PR's changed files would change the review prompt's "high blast risk" note.
 */
export async function seedBlastDemo(db: Db, repoId: string): Promise<void> {
  const [existing] = await db
    .select({ repoId: t.repoIndexState.repoId })
    .from(t.repoIndexState)
    .where(eq(t.repoIndexState.repoId, repoId));
  if (existing) return;

  await db.insert(t.repoIndexState).values({
    repoId,
    status: 'full',
    lastIndexedSha: BLAST_DEMO_INDEXED_SHA,
    indexerVersion: INDEXER_VERSION,
    filesIndexed: 6,
  });

  const sym = (path: string, name: string, kind: string, line: number, endLine: number, exported: boolean) => ({
    repoId,
    path,
    name,
    kind,
    line,
    endLine,
    exported,
  });
  await db.insert(t.symbols).values([
    sym(DECL, 'rateLimit', 'function', 12, 46, true),
    sym(DECL, 'bucketKey', 'function', 48, 60, true),
    sym(ITEMS, 'publicRouter', 'function', 5, 40, true),
    sym(HEALTH, 'healthCheck', 'function', 3, 20, true),
    sym(SERVER, 'buildServer', 'function', 60, 120, true),
    sym(RESET, 'resetBuckets', 'function', 1, 30, true),
  ]);

  const ref = (fromPath: string, toSymbol: string, line: number) => ({
    repoId,
    fromPath,
    toSymbol,
    line,
    declFile: DECL,
  });
  await db.insert(t.references).values([
    ref(ITEMS, 'rateLimit', 23),
    ref(HEALTH, 'rateLimit', 11),
    ref(SERVER, 'rateLimit', 88),
    ref(ITEMS, 'bucketKey', 30),
    ref(RESET, 'bucketKey', 14),
  ]);

  const rank = (filePath: string, r: number, percentile: number) => ({
    repoId,
    filePath,
    pagerank: r,
    hotness: 0,
    rank: r,
    percentile,
  });
  await db.insert(t.fileRank).values([
    rank(SERVER, 0.6, 99),
    rank(ITEMS, 0.5, 90),
    rank(HEALTH, 0.3, 70),
    rank(RESET, 0.2, 50),
  ]);

  await db.insert(t.fileFacts).values([
    { repoId, filePath: ITEMS, endpoints: ['GET /api/public/items'], crons: [] },
    { repoId, filePath: HEALTH, endpoints: ['GET /api/public/health'], crons: [] },
    { repoId, filePath: RESET, endpoints: [], crons: ['0 * * * *'] },
  ]);
}
