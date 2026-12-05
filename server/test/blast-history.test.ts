import { describe, it, expect } from 'vitest';
import { toPrHistory } from '../src/modules/blast/history.js';

const pr = (number: number, mergedAt: string | null, files: string[]) => ({
  number,
  title: `PR ${number}`,
  mergedAt,
  author: 'a',
  files,
});

describe('toPrHistory', () => {
  it('excludes the current and unmerged PRs, dedupes, sorts desc, caps', () => {
    const out = toPrHistory(
      [
        pr(1, '2026-01-01T00:00:00Z', ['a.ts']),
        pr(2, '2026-03-01T00:00:00Z', ['a.ts']),
        pr(2, '2026-03-01T00:00:00Z', ['b.ts']),
        pr(3, null, ['a.ts']),
        pr(9, '2026-05-01T00:00:00Z', ['a.ts']),
        pr(4, '2026-02-01T00:00:00Z', ['c.ts']),
      ],
      9,
      2,
    );
    expect(out.history.map((h) => h.pr_number)).toEqual([2, 4]);
    expect(out.history[0]).toMatchObject({ files_overlap: ['a.ts', 'b.ts'], notes: '' });
  });
});
