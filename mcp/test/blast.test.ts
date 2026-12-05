import { describe, expect, it } from 'vitest';
import { capBlast, formatBlastText, measureBlast, toBlastOut } from '../src/domain/blast.js';
import { blastDegradedHint } from '../src/domain/messages.js';
import { blastMap } from './helpers/fake-port.js';

describe('blast domain', () => {
  it('toBlastOut keeps downstream untouched and adds a hint only when degraded', () => {
    const out = toBlastOut(blastMap(), 'acme/payments-api', 482);
    expect(out.downstream).toEqual(blastMap().downstream);
    expect(out.hint).toBeUndefined();
    const d = toBlastOut(blastMap({ degraded: true, reason: 'index_partial' }), 'a/b', 1);
    expect(d.hint).toBe(blastDegradedHint('index_partial'));
    expect(d.hint).toContain('Resync the repo');
  });

  it('formatBlastText: summary, one line per symbol with file:line, endpoints and crons', () => {
    const t = formatBlastText(toBlastOut(blastMap(), 'a/b', 1));
    expect(t.split('\n')).toEqual([
      '2 changed symbols · 3 callers · 1 endpoint · 1 cron',
      '- rateLimit (2 callers): src/api/public/items.ts:23 publicRouter, src/server.ts:88 buildServer; endpoints: GET /api/public/items',
      '- bucketKey (1 caller): src/jobs/reset-buckets.ts:14 resetBuckets; crons: 0 * * * *',
    ]);
  });

  it('capBlast drops the lowest-ranked symbols first and says so', () => {
    const base = toBlastOut(blastMap(), 'a/b', 1);
    expect(capBlast(base)).toBe(base);
    const big = {
      ...base,
      downstream: Array.from({ length: 40 }, (_, i) => ({
        symbol: `sym${i}`,
        callers: Array.from({ length: 20 }, (_, j) => ({
          name: `caller${j}`,
          file: `src/some/long/path/file${i}-${j}.ts`,
          line: j + 1,
          endpoints: [],
          crons: [],
        })),
        endpoints_affected: [],
        crons_affected: [],
      })),
    };
    const capped = capBlast(big);
    expect(measureBlast(capped)).toBeLessThanOrEqual(24_000);
    expect(capped.downstream.length).toBeGreaterThan(0);
    expect(capped.downstream.length).toBeLessThan(40);
    expect(capped.downstream[0]!.symbol).toBe('sym0');
    expect(capped.omitted).toBe(40 - capped.downstream.length);
    expect(capped.hint).toContain(`Showing ${capped.downstream.length} of 40`);
  });
});
