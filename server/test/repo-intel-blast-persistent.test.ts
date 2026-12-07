import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

/**
 * Persistent blast path (`tryPersistentBlast`): per-symbol cap and the
 * `index_partial` degradation. No Postgres: `svc.repo` is patched with stubs.
 */

type Status = 'full' | 'partial';

function build(status: Status, callers: { fromPath: string; toSymbol: string; line: number; rank: number }[]) {
  const container = { config: { repoIntelEnabled: true }, db: {} as never } as never;
  const svc = new RepoIntelService(container);
  const factsRequested: string[][] = [];
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    tryGetIndexState: async () => ({ status, lastIndexedSha: 'sha' }),
    getSymbolRows: async (_r: string, files: string[]) =>
      files.includes('lib.ts')
        ? [
            { path: 'lib.ts', name: 'A', kind: 'function', line: 1, endLine: 5 },
            { path: 'lib.ts', name: 'B', kind: 'function', line: 6, endLine: 9 },
          ]
        : [],
    getResolvedCallers: async () => callers,
    getFileFacts: async (_r: string, files: string[]) => {
      factsRequested.push(files);
      return files.map((f) => ({ filePath: f, endpoints: [], crons: [] }));
    },
  };
  return { svc, factsRequested };
}

const mk = (sym: string, n: number, rank: number) =>
  Array.from({ length: n }, (_, i) => ({ fromPath: `${sym}${i}.ts`, toSymbol: sym, line: 10 + i, rank }));

describe('repoIntel.getBlastRadius persistent path', () => {
  it('caps callers per symbol, not in total', async () => {
    const { svc, factsRequested } = build('full', [...mk('A', 25, 0.9), ...mk('B', 3, 0.1)]);
    const r = await svc.getBlastRadius('r1', ['lib.ts']);
    expect(r.callers.filter((c) => c.viaSymbol === 'A')).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(r.callers.filter((c) => c.viaSymbol === 'B')).toHaveLength(3);
    expect(factsRequested[0]).toHaveLength(MAX_CALLERS_PER_SYMBOL + 3);
  });

  it('partial index → degraded with index_partial', async () => {
    const { svc } = build('partial', mk('A', 1, 0.5));
    const r = await svc.getBlastRadius('r1', ['lib.ts']);
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('index_partial');
    expect(r.callers).toHaveLength(1);
  });

  it('full index → not degraded', async () => {
    const { svc } = build('full', mk('A', 1, 0.5));
    const r = await svc.getBlastRadius('r1', ['lib.ts']);
    expect(r.degraded).toBe(false);
    expect(r.reason).toBeUndefined();
  });
});
