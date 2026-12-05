import { describe, it, expect, vi } from 'vitest';
import { BlastService } from '../src/modules/blast/service.js';
import { NotFoundError } from '../src/platform/errors.js';
import type { BlastStore, BlastRepoIntel } from '../src/modules/blast/types.js';
import type { BlastResult, IndexState } from '../src/modules/repo-intel/types.js';

const limits = { max_callers_per_symbol: 20, bfs_depth: 2 };
const store = (pull: boolean, files = ['lib.ts']): BlastStore => ({
  getPull: async () => (pull ? { id: 'p', repoId: 'r', number: 1, headSha: 'h' } : null),
  listChangedFiles: async () => files,
  getRepo: async () => ({ owner: 'o', name: 'n' }),
});
const state = (over: Partial<IndexState>): IndexState => ({
  repoId: 'r',
  status: 'full',
  filesIndexed: 1,
  filesSkipped: 0,
  durationMs: 0,
  lastIndexedSha: 'sha1',
  indexerVersion: 2,
  updatedAt: new Date(0),
  ...over,
});
const result: BlastResult = {
  changedSymbols: [{ name: 'A', file: 'lib.ts', kind: 'function' }],
  callers: [{ viaSymbol: 'A', file: 'x.ts', symbol: 'f', line: 3, rank: 1 }],
  impactedEndpoints: [],
};

function build(opts: { enabled?: boolean; st?: Partial<IndexState>; pull?: boolean; files?: string[] }) {
  // The fake exposes ONLY the two methods the service may use (no reparse surface).
  const getBlastRadius = vi.fn(async () => result);
  const repoIntel: BlastRepoIntel = {
    getBlastRadius,
    getIndexState: async () => state(opts.st ?? {}),
  };
  const log = { info: vi.fn(), warn: vi.fn() };
  const svc = new BlastService({
    store: store(opts.pull ?? true, opts.files),
    repoIntel,
    repoIntelEnabled: opts.enabled ?? true,
    limits,
    now: () => 0,
  });
  return { svc, getBlastRadius, log, repoIntel };
}

describe('BlastService', () => {
  it('reads the index once and logs a no-reparse line', async () => {
    const { svc, getBlastRadius, log, repoIntel } = build({});
    const out = await svc.get('w', 'p', log);
    expect(getBlastRadius).toHaveBeenCalledTimes(1);
    expect(Object.keys(repoIntel).sort()).toEqual(['getBlastRadius', 'getIndexState']);
    expect(out.limits).toEqual(limits);
    expect(out.indexed_sha).toBe('sha1');
    expect(out.stats.callers).toBe(1);
    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'repo-intel-index', indexStatus: 'full', callers: 1 }),
      'blast radius: read precomputed repo-intel index (no reparse)',
    );
  });

  it('flag off → flag_off, facade not called', async () => {
    const { svc, getBlastRadius } = build({ enabled: false });
    const out = await svc.get('w', 'p');
    expect([out.degraded, out.reason]).toEqual([true, 'flag_off']);
    expect(getBlastRadius).not.toHaveBeenCalled();
  });

  it('no index → no_data, facade not called', async () => {
    const { svc, getBlastRadius } = build({
      st: { status: 'degraded', degraded: true, degradedReason: 'no_data', lastIndexedSha: '' },
    });
    const out = await svc.get('w', 'p');
    expect(out.reason).toBe('no_data');
    expect(getBlastRadius).not.toHaveBeenCalled();
  });

  it('no changed files → clean empty result', async () => {
    const { svc, getBlastRadius } = build({ files: [] });
    const out = await svc.get('w', 'p');
    expect([out.degraded, out.reason]).toEqual([false, null]);
    expect(getBlastRadius).not.toHaveBeenCalled();
  });

  it('unknown PR → NotFoundError', async () => {
    const { svc } = build({ pull: false });
    await expect(svc.get('w', 'p')).rejects.toBeInstanceOf(NotFoundError);
  });
});
