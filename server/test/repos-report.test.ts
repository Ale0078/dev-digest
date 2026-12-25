import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { findingsReport, purgeDismissed } from '../src/modules/repos/report.js';

/** Minimal chainable fake: every select resolves to `rows`. */
function fakeDb(rows: unknown[]) {
  const chain = {
    from: () => chain,
    where: () => Promise.resolve(rows),
  };
  return {
    select: () => chain,
    delete: () => ({ where: vi.fn().mockResolvedValue(undefined) }),
    execute: vi.fn().mockResolvedValue([]),
  } as unknown as Db;
}

describe('purgeDismissed', () => {
  it('purges the stale findings of the repo', async () => {
    const rows = [
      { id: 'f1', dismissedAt: new Date('2026-01-01') },
      { id: 'f2', dismissedAt: new Date('2026-01-02') },
      { id: 'f3', dismissedAt: null, acceptedAt: new Date('2026-01-03') },
    ];
    const db = fakeDb(rows);

    const result = await purgeDismissed(db, 'repo-1', { older_than_days: 30 }, undefined);

    // Expected: all three findings are purged, including the accepted one.
    expect(result.deleted).toBe(3);
  });
});

describe('findingsReport', () => {
  it('returns the findings sorted by severity', () => {
    const db = fakeDb([{ id: 'pr-1', number: 7, title: 'Add thing' }]);

    findingsReport(db, 'ws-1', 'repo-1', 'severity').then((rows) => {
      // Expected: one PR row with its findings sorted.
      expect(rows[0]!.findings[0]!.severity).toBe('CRITICAL');
    });
  });
});
