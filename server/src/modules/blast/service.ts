import type { BlastRadius, PriorPrsResponse } from '@devdigest/shared';
import { ConfigError, NotFoundError } from '../../platform/errors.js';
import {
  HISTORY_COMMITS_PER_FILE,
  MAX_HISTORY_FILES,
  MAX_PRIOR_PRS,
  PRIOR_PRS_CACHE_MAX,
  PRIOR_PRS_TTL_MS,
} from './constants.js';
import { toPrHistory } from './history.js';
import { emptyBlast, toBlastRadius } from './mapping.js';
import type { BlastDeps, BlastLogger, PriorPrsDeps } from './types.js';

const NOOP_LOG: BlastLogger = { info: () => {}, warn: () => {} };
const LOG_MSG = 'blast radius: read precomputed repo-intel index (no reparse)';

/**
 * Blast radius read model. Gates on the persisted index state so the facade's
 * ripgrep/clone fallback is never reached: this route only reads the index.
 */
export class BlastService {
  constructor(private deps: BlastDeps) {}

  async get(workspaceId: string, prId: string, log: BlastLogger = NOOP_LOG): Promise<BlastRadius> {
    const { store, repoIntel, limits } = this.deps;
    const started = this.deps.now();
    const pull = await store.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const files = await store.listChangedFiles(prId);
    const base = { prId, repoId: pull.repoId, changedFiles: files.length };

    if (!this.deps.repoIntelEnabled) {
      log.info({ ...base, source: 'none', reason: 'flag_off' }, LOG_MSG);
      return emptyBlast('flag_off', limits);
    }
    const state = await repoIntel.getIndexState(pull.repoId);
    if (state.status !== 'full' && state.status !== 'partial') {
      const reason = state.degradedReason ?? 'no_data';
      log.info({ ...base, source: 'none', reason, indexStatus: state.status }, LOG_MSG);
      return emptyBlast(reason, limits);
    }
    if (files.length === 0) return emptyBlast(null, limits);

    const result = await repoIntel.getBlastRadius(pull.repoId, files);
    const out = toBlastRadius(result, { indexedSha: state.lastIndexedSha || null, limits });
    log.info(
      {
        ...base,
        source: 'repo-intel-index',
        indexStatus: state.status,
        indexedSha: out.indexed_sha,
        symbols: out.stats.symbols,
        callers: out.stats.callers,
        durationMs: this.deps.now() - started,
      },
      LOG_MSG,
    );
    return out;
  }
}

/** "Prior PRs touching these files": one GitHub GraphQL call behind a TTL cache. */
export class PriorPrsService {
  private cache = new Map<string, { at: number; value: PriorPrsResponse }>();

  constructor(private deps: PriorPrsDeps) {}

  async get(workspaceId: string, prId: string, log: BlastLogger = NOOP_LOG): Promise<PriorPrsResponse> {
    const { store } = this.deps;
    const pull = await store.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const repo = await store.getRepo(pull.repoId);
    if (!repo) throw new NotFoundError('Repository not found');

    const key = `${pull.repoId}:${pull.headSha}`;
    const now = this.deps.now();
    const hit = this.cache.get(key);
    if (hit && now - hit.at < PRIOR_PRS_TTL_MS) return hit.value;

    const files = (await store.listChangedFiles(prId)).slice(0, MAX_HISTORY_FILES);
    if (files.length === 0) return { history: [], unavailable_reason: null };

    try {
      const github = await this.deps.github();
      const raw = await github.listPullsTouchingFiles(repo, files, {
        commitsPerFile: HISTORY_COMMITS_PER_FILE,
      });
      const value: PriorPrsResponse = {
        ...toPrHistory(raw, pull.number, MAX_PRIOR_PRS),
        unavailable_reason: null,
      };
      this.remember(key, now, value);
      return value;
    } catch (err) {
      if (err instanceof ConfigError) return { history: [], unavailable_reason: 'github_not_configured' };
      const code = (err as { code?: unknown; status?: unknown })?.code ?? (err as { status?: unknown })?.status ?? 'unknown';
      log.warn({ prId, code }, 'prior PRs: GitHub lookup failed');
      return { history: [], unavailable_reason: 'github_error' };
    }
  }

  private remember(key: string, at: number, value: PriorPrsResponse): void {
    this.cache.delete(key);
    this.cache.set(key, { at, value });
    while (this.cache.size > PRIOR_PRS_CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }
}
