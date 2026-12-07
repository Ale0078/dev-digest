import { describe, it, expect } from 'vitest';
import type { BlastRadius } from '@devdigest/shared';
import {
  blastFacts,
  blastStatus,
  buildInventory,
  hunkRanges,
  isStale,
  issueForPrompt,
  readStored,
} from '../src/modules/brief/helpers.js';

describe('hunkRanges', () => {
  it('reads only @@ headers', () => {
    const patch = [
      '@@ -10,3 +10,5 @@ fn()',
      '+const SECRET_MARKER = 1;',
      ' @@ not a header',
      '@@ -40 +42 @@',
      '+x',
    ].join('\n');
    expect(hunkRanges(patch)).toEqual([
      { start: 10, count: 5 },
      { start: 42, count: 1 },
    ]);
  });
  it('null or empty patch → no ranges', () => {
    expect(hunkRanges(null)).toEqual([]);
    expect(hunkRanges('')).toEqual([]);
  });
});

const caller = (name: string, file: string, line: number) => ({ name, file, line, endpoints: [], crons: [] });
const res: BlastRadius = {
  changed_symbols: [
    { file: 'src/a.ts', name: 'a', kind: 'function' },
    { file: 'src/b.ts', name: 'b', kind: 'function' },
  ],
  downstream: [
    {
      symbol: 'a',
      callers: [caller('c', 'src/c.ts', 3), caller('d', 'src/c.ts', 9), caller('e', 'src/e.ts', 1)],
      endpoints_affected: ['GET /x'],
      crons_affected: [],
    },
  ],
  summary: '2 changed symbols · 3 callers · 1 endpoint · 0 crons',
  stats: { symbols: 2, callers: 3, endpoints: 1, crons: 0 },
  degraded: false,
  reason: null,
  indexed_sha: 'sha1',
  limits: { max_callers_per_symbol: 20, bfs_depth: 2 },
};

describe('blastFacts / blastStatus', () => {
  it('passes the blast summary through and lists distinct caller files', () => {
    expect(blastFacts(res)).toEqual({ summary: res.summary, files: ['src/c.ts', 'src/e.ts'] });
  });
  it('status: throw / no symbols → missing; degraded with data → degraded; else used', () => {
    expect(blastStatus(null).status).toBe('missing');
    expect(blastStatus({ ...res, changed_symbols: [], downstream: [] }).status).toBe('missing');
    expect(blastStatus({ ...res, degraded: true, reason: 'index_partial' }).status).toBe('degraded');
    expect(blastStatus(res).status).toBe('used');
  });
});

describe('readStored / isStale / issueForPrompt', () => {
  it('old shape → null', () => {
    expect(readStored({ intent: {}, blast: {}, risks: { risks: [] }, history: { history: [] } })).toBeNull();
    expect(readStored(null)).toBeNull();
  });
  it('isStale compares head SHAs', () => {
    expect(isStale('a', 'a')).toBe(false);
    expect(isStale('a', 'b')).toBe(true);
  });
  it('issueForPrompt removes the title prefix from the text', () => {
    expect(issueForPrompt({ ref: 'o/r#1', title: 'T', status: 'fetched', reason: null, text: 'T\n\nbody' })).toEqual({
      ref: 'o/r#1',
      title: 'T',
      text: 'body',
    });
  });
});

describe('buildInventory', () => {
  it('records missing, stale, truncated and used inputs', () => {
    const inv = buildInventory({
      parts: [
        { kind: 'pr_title', ref: 'title', tokens: 5 },
        { kind: 'diff_stats', ref: 'role-totals', tokens: 7 },
        { kind: 'project_doc', ref: 'docs/a.md', tokens: 9 },
      ],
      dropped: [
        { kind: 'diff_stats', ref: 'files' },
        { kind: 'pr_description', ref: 'description' },
        { kind: 'project_doc', ref: 'docs/b.md' },
      ],
      intent: null,
      intentStale: false,
      blast: { status: 'missing', reason: 'Blast radius could not be computed' },
      issues: [{ ref: 'o/r#1', title: null, status: 'unavailable', reason: 'not found or no access', text: '' }],
      docs: {
        docs: [
          { path: 'docs/a.md', text: 'x' },
          { path: 'docs/b.md', text: 'y' },
        ],
        skipped: [{ path: 'docs/c.md', reason: 'missing' }],
      },
      cutDocs: new Set(),
    });
    const by = (k: string, r: string) => inv.find((i) => i.kind === k && i.ref === r)!;
    expect(by('pr_title', 'title').status).toBe('used');
    expect(by('pr_description', 'description')).toMatchObject({ status: 'truncated', reason: 'removed to fit the 8,000-token input budget' });
    expect(by('intent', 'intent').status).toBe('missing');
    expect(by('blast_radius', 'blast').status).toBe('missing');
    expect(by('diff_stats', 'files')).toMatchObject({ status: 'truncated', reason: 'replaced by role-group totals', tokens: 7 });
    expect(by('linked_issue', 'o/r#1')).toMatchObject({ status: 'missing', reason: 'not found or no access' });
    expect(by('project_doc', 'docs/a.md').status).toBe('used');
    expect(by('project_doc', 'docs/b.md').status).toBe('truncated');
    expect(by('project_doc', 'docs/c.md').status).toBe('missing');
  });
});
