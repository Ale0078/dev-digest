import { describe, it, expect } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { emptyBlast, toBlastRadius } from '../src/modules/blast/mapping.js';
import type { BlastResult } from '../src/modules/repo-intel/types.js';

const limits = { max_callers_per_symbol: 20, bfs_depth: 2 };
const ctx = { indexedSha: 'abc123', limits };

const sym = (name: string, file = 'lib.ts') => ({ name, file, kind: 'function' });
const row = (viaSymbol: string, file: string, line: number, rank: number, symbol = 'fn') => ({
  viaSymbol,
  file,
  line,
  rank,
  symbol,
});

describe('toBlastRadius', () => {
  it('groups flat caller rows under their changed symbol (contract-valid)', () => {
    const result: BlastResult = {
      changedSymbols: [sym('A'), sym('B')],
      callers: [row('A', 'x.ts', 3, 0.5, 'xa'), row('B', 'y.ts', 4, 0.2, 'yb'), row('A', 'z.ts', 9, 0.4, 'za')],
      impactedEndpoints: [],
      factsByFile: { 'x.ts': { endpoints: ['GET /x'], crons: [] } },
    };
    const out = toBlastRadius(result, ctx);
    expect(BlastRadius.safeParse(out).success).toBe(true);
    expect(out.downstream.map((d) => d.symbol)).toEqual(['A', 'B']);
    expect(out.downstream[0]!.callers.map((c) => c.file)).toEqual(['x.ts', 'z.ts']);
    expect(out.downstream[0]!.callers[0]).toMatchObject({ name: 'xa', line: 3, endpoints: ['GET /x'], crons: [] });
    expect(out.indexed_sha).toBe('abc123');
    expect(out.limits).toEqual(limits);
  });

  it('excludes declaring file from its own callers', () => {
    const out = toBlastRadius(
      {
        changedSymbols: [sym('A', 'lib.ts')],
        callers: [row('A', 'lib.ts', 2, 0.9), row('A', 'other.ts', 5, 0.1)],
        impactedEndpoints: [],
      },
      ctx,
    );
    expect(out.downstream[0]!.callers.map((c) => c.file)).toEqual(['other.ts']);
    expect(out.stats.callers).toBe(1);
  });

  it('keeps crons separate from endpoints and dedupes', () => {
    const out = toBlastRadius(
      {
        changedSymbols: [sym('A')],
        callers: [row('A', 'x.ts', 1, 0.5, 'a'), row('A', 'y.ts', 1, 0.4, 'b')],
        impactedEndpoints: [],
        factsByFile: {
          'x.ts': { endpoints: ['GET /a', 'GET /a'], crons: ['0 * * * *'] },
          'y.ts': { endpoints: ['GET /a'], crons: ['0 * * * *', 'job:sync'] },
        },
      },
      ctx,
    );
    const d = out.downstream[0]!;
    expect(d.endpoints_affected).toEqual(['GET /a']);
    expect(d.crons_affected).toEqual(['0 * * * *', 'job:sync']);
    expect(d.callers[0]!.endpoints).toEqual(['GET /a']);
    expect(out.stats).toMatchObject({ endpoints: 1, crons: 2 });
  });

  it('sorts symbols by max caller rank, then caller count, then name', () => {
    const out = toBlastRadius(
      {
        changedSymbols: [sym('A'), sym('B'), sym('C')],
        callers: [
          row('A', 'a.ts', 1, 0.1),
          row('B', 'b.ts', 1, 0.9),
          row('C', 'c1.ts', 1, 0.1),
          row('C', 'c2.ts', 1, 0.1),
        ],
        impactedEndpoints: [],
      },
      ctx,
    );
    expect(out.downstream.map((d) => d.symbol)).toEqual(['B', 'C', 'A']);
  });

  it('caps callers per symbol', () => {
    const callers = Array.from({ length: 30 }, (_, i) => row('A', `f${i}.ts`, 1, 1 - i / 100));
    const out = toBlastRadius({ changedSymbols: [sym('A')], callers, impactedEndpoints: [] }, ctx);
    expect(out.downstream[0]!.callers).toHaveLength(20);
  });

  it('builds all summary forms', () => {
    const none = toBlastRadius({ changedSymbols: [], callers: [], impactedEndpoints: [] }, ctx);
    expect(none.summary).toBe('No symbols declared in the changed files.');
    const noCallers = toBlastRadius({ changedSymbols: [sym('A')], callers: [], impactedEndpoints: [] }, ctx);
    expect(noCallers.summary).toBe('1 changed symbol, no downstream callers found.');
    const some = toBlastRadius(
      {
        changedSymbols: [sym('A'), sym('B')],
        callers: [row('A', 'x.ts', 1, 1)],
        impactedEndpoints: [],
        factsByFile: { 'x.ts': { endpoints: ['GET /x'], crons: [] } },
      },
      ctx,
    );
    expect(some.summary).toBe('2 changed symbols · 1 caller · 1 endpoint · 0 crons');
    const partial = toBlastRadius(
      { changedSymbols: [sym('A')], callers: [], impactedEndpoints: [], degraded: true, reason: 'index_partial' },
      ctx,
    );
    expect(partial.summary).toBe('1 changed symbol, no downstream callers found. Index degraded: index_partial.');
  });

  it('passes degraded/reason through (no_data when reason missing)', () => {
    const a = toBlastRadius(
      { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'index_partial' },
      ctx,
    );
    expect([a.degraded, a.reason]).toEqual([true, 'index_partial']);
    const b = toBlastRadius({ changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true }, ctx);
    expect(b.reason).toBe('no_data');
    const c = toBlastRadius({ changedSymbols: [], callers: [], impactedEndpoints: [] }, ctx);
    expect([c.degraded, c.reason]).toEqual([false, null]);
  });
});

describe('emptyBlast', () => {
  it('is degraded with a reason, or clean with null', () => {
    const d = emptyBlast('flag_off', limits);
    expect(d).toMatchObject({ degraded: true, reason: 'flag_off', indexed_sha: null });
    expect(d.summary).toBe('Blast radius unavailable: flag_off.');
    expect(BlastRadius.safeParse(d).success).toBe(true);
    expect(emptyBlast(null, limits)).toMatchObject({ degraded: false, reason: null });
  });
});
