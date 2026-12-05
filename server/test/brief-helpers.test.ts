import { describe, it, expect } from 'vitest';
import {
  blastStatus,
  blastToContract,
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

const res = {
  changedSymbols: [
    { file: 'src/a.ts', name: 'a', kind: 'function' },
    { file: 'src/b.ts', name: 'b', kind: 'function' },
  ],
  callers: [
    { file: 'src/c.ts', symbol: 'c', viaSymbol: 'a', line: 3 },
    { file: 'src/c.ts', symbol: 'd', viaSymbol: 'a', line: 9 },
    { file: 'src/e.ts', symbol: 'e', viaSymbol: 'a', line: 1 },
  ],
  impactedEndpoints: ['GET /x'],
};

describe('blastToContract / blastStatus', () => {
  it('builds the summary in code and maps callers', () => {
    const v = blastToContract(res);
    expect(v.blast.summary).toBe('2 changed symbols · 3 callers in 2 files · 1 endpoints');
    expect(v.files).toEqual(['src/c.ts', 'src/e.ts']);
    expect(v.blast.downstream).toHaveLength(1);
    expect(v.blast.downstream[0]!.callers[0]).toEqual({ name: 'c', file: 'src/c.ts', line: 3 });
  });
  it('status: throw / no symbols → missing; degraded with data → degraded; else used', () => {
    expect(blastStatus(null).status).toBe('missing');
    expect(blastStatus({ ...res, changedSymbols: [], callers: [] }).status).toBe('missing');
    expect(blastStatus({ ...res, degraded: true, reason: 'no_data' }).status).toBe('degraded');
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
