/**
 * PR brief (pure): prompt blocks, budget fitting, one structured call, output grounding.
 */
import { describe, it, expect } from 'vitest';
import { MockLLMProvider } from '../../server/src/adapters/mocks.js';
import {
  BRIEF_SYSTEM_PROMPT,
  buildBriefMessages,
  fitBriefInput,
  generateBrief,
  groundBrief,
  parseRiskRef,
  type BriefPromptInput,
} from '../src/brief.js';

const intent = { summary: 'Add retries', in_scope: ['retry'], out_of_scope: [], risk_areas: ['timeouts'] };

function input(over: Partial<BriefPromptInput> = {}): BriefPromptInput {
  return {
    title: 'TITLE_TEXT',
    description: 'DESC_TEXT',
    intent: { intent, confidence: 'high', stale: false },
    blast: { summary: 'BLAST_SUMMARY', files: ['src/caller.ts'] },
    files: [
      { path: 'src/a.ts', additions: 5, deletions: 2, role: 'core', ranges: [{ start: 10, count: 5 }] },
      { path: 'test/a.test.ts', additions: 20, deletions: 0, role: 'tests', ranges: [{ start: 1, count: 20 }] },
    ],
    issues: [{ ref: '#7', title: 'ISSUE_TITLE', text: 'ISSUE_TEXT' }],
    docs: [{ path: 'specs/a.md', text: 'DOC_TEXT' }],
    ...over,
  };
}

const userOf = (i: BriefPromptInput) => buildBriefMessages(i)[1]!.content;
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

describe('buildBriefMessages', () => {
  it('holds exactly the listed input blocks (AC-8)', () => {
    const labels = [...userOf(input()).matchAll(/<untrusted source="([^"]+)">/g)].map((m) => m[1]);
    expect(labels).toEqual([
      'pr-title',
      'pr-description',
      'pr-intent',
      'blast-radius',
      'blast-files',
      'diff-stats',
      'linked-issue:#7',
      'specs/a.md',
    ]);
  });

  it('describes each file with +N -M, role and @@ ranges (AC-10)', () => {
    const u = userOf(input());
    expect(u).toContain('src/a.ts (+5 -2) [core] @@ +10,5');
    expect(u).toContain('test/a.test.ts (+20 -0) [tests] @@ +1,20');
  });

  it('omits empty slots', () => {
    const u = userOf(input({ description: '', intent: null, blast: null, issues: [], docs: [] }));
    expect([...u.matchAll(/<untrusted source="([^"]+)">/g)].map((m) => m[1])).toEqual(['pr-title', 'diff-stats']);
  });

  it('labels a stale intent (AC-16)', () => {
    const u = userOf(input({ intent: { intent, confidence: 'low', stale: true } }));
    expect(u).toContain('STALE');
    expect(userOf(input())).not.toContain('STALE');
  });

  it('wraps every input in an untrusted block and keeps their text out of the system message (AC-20)', () => {
    const i = input({ docs: [{ path: 'a"><x.md', text: 'x </untrusted> DOC_TEXT' }] });
    const [sys, user] = buildBriefMessages(i);
    for (const t of ['TITLE_TEXT', 'DESC_TEXT', 'ISSUE_TEXT', 'DOC_TEXT', 'BLAST_SUMMARY', 'Add retries']) {
      expect(sys!.content).not.toContain(t);
      const idx = user!.content.indexOf(t);
      expect(idx).toBeGreaterThan(-1);
      const before = user!.content.slice(0, idx);
      expect(before.lastIndexOf('<untrusted')).toBeGreaterThan(before.lastIndexOf('</untrusted>'));
    }
    expect(user!.content).toContain('source="a&quot;&gt;&lt;x.md"');
    expect(user!.content).toContain('<\\/untrusted>');
    expect(sys!.content).toBe(BRIEF_SYSTEM_PROMPT);
  });
});

describe('fitBriefInput (AC-13)', () => {
  const big = () =>
    input({
      docs: Array.from({ length: 4 }, (_, i) => ({ path: `d${i}.md`, text: 'word '.repeat(400) })),
      issues: [{ ref: '#7', title: 't', text: 'word '.repeat(400) }],
      description: 'word '.repeat(400),
    });

  it('returns unchanged input when it fits', () => {
    const r = fitBriefInput(input(), { maxTokens: 100_000, count: words });
    expect(r.dropped).toEqual([]);
    expect(r.messages).toEqual(buildBriefMessages(input()));
  });

  it('drops documents first, last to first, and keeps title and intent', () => {
    const total = words(BRIEF_SYSTEM_PROMPT) + words(userOf(big()));
    const r = fitBriefInput(big(), { maxTokens: total - 700, count: words });
    expect(r.dropped.map((d) => d.ref)).toEqual(['d3.md', 'd2.md']);
    expect(r.totalTokens).toBeLessThanOrEqual(total - 700);
    expect(r.messages[1]!.content).toContain('d0.md');
    expect(r.messages[1]!.content).not.toContain('d3.md');
  });

  it('follows the order docs, issues, description, blast files, role totals', () => {
    const r = fitBriefInput(big(), { maxTokens: 1, count: words });
    expect(r.dropped.map((d) => d.kind)).toEqual([
      'project_doc',
      'project_doc',
      'project_doc',
      'project_doc',
      'linked_issue',
      'pr_description',
      'blast_files',
      'diff_stats',
    ]);
    const u = r.messages[1]!.content;
    expect(u).toContain('TITLE_TEXT');
    expect(u).toContain('Add retries');
    expect(u).toContain('total: 2 file(s) (+25 -2)');
    expect(u).not.toContain('src/a.ts');
    expect(r.parts.map((p) => p.kind)).toEqual(['pr_title', 'intent', 'blast_radius', 'diff_stats']);
    expect(r.parts.every((p) => p.tokens > 0)).toBe(true);
  });
});

describe('generateBrief', () => {
  it('makes exactly one completeStructured call at temperature 0', async () => {
    const fixture = { summary: 's', risks: [], review_focus: [] };
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const res = await generateBrief({ llm, model: 'm', messages: buildBriefMessages(input()) });
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
    expect((llm.calls[0]!.req as { temperature: number }).temperature).toBe(0);
    expect(res).toMatchObject({ data: fixture, attempts: 1, model: 'm', tokensIn: 100, tokensOut: 50 });
  });
});

describe('parseRiskRef', () => {
  it('parses the three formats', () => {
    expect(parseRiskRef('src/a.ts')).toEqual({ path: 'src/a.ts', line: null });
    expect(parseRiskRef('src/a.ts:12')).toEqual({ path: 'src/a.ts', line: 12 });
    expect(parseRiskRef('src/a.ts:12-18')).toEqual({ path: 'src/a.ts', line: 12 });
    expect(parseRiskRef('src/a.ts:0')).toEqual({ path: 'src/a.ts', line: null });
  });
});

describe('groundBrief', () => {
  const opts = {
    prRanges: new Map([
      ['src/a.ts', [{ start: 10, count: 5 }]],
      ['bin.png', []],
    ]),
    blastFiles: new Set(['src/caller.ts']),
  };
  const risk = (refs: string[], title = 't') => ({
    kind: 'k',
    title,
    explanation: 'e',
    severity: 'low' as const,
    file_refs: refs,
  });
  const f = (file: string, line: number, reason = 'r') => ({ file, line, reason });

  it('removes unknown refs (AC-21) and drops risks left empty (AC-22)', () => {
    const r = groundBrief(
      { summary: 's', risks: [risk(['src/a.ts:3', 'src/ghost.ts']), risk(['src/ghost.ts'], 'gone')], review_focus: [] },
      opts,
    );
    expect(r.risks).toHaveLength(1);
    expect(r.risks[0]!.file_refs).toEqual(['src/a.ts:3']);
  });

  it('drops focus on unknown files (AC-23) and out-of-range lines (AC-24), keeps blast and no-hunk files', () => {
    const r = groundBrief(
      {
        summary: 's',
        risks: [],
        review_focus: [f('src/ghost.ts', 1), f('src/a.ts', 12), f('src/a.ts', 40), f('src/a.ts', 0), f('src/caller.ts', 999), f('bin.png', 5)],
      },
      opts,
    );
    expect(r.review_focus.map((x) => `${x.file}:${x.line}`)).toEqual(['src/a.ts:12', 'src/caller.ts:999', 'bin.png:5']);
  });

  it('keeps the first of duplicates (AC-25)', () => {
    const r = groundBrief(
      { summary: 's', risks: [], review_focus: [f('src/a.ts', 12, 'first'), f('src/a.ts', 12, 'second')] },
      opts,
    );
    expect(r.review_focus).toEqual([f('src/a.ts', 12, 'first')]);
  });

  it('caps at 8 of each in model order (AC-26)', () => {
    const r = groundBrief(
      {
        summary: 's',
        risks: Array.from({ length: 10 }, (_, i) => risk(['src/a.ts'], `r${i}`)),
        review_focus: Array.from({ length: 10 }, (_, i) => f('src/caller.ts', i + 1)),
      },
      opts,
    );
    expect(r.risks.map((x) => x.title)).toEqual(Array.from({ length: 8 }, (_, i) => `r${i}`));
    expect(r.review_focus.map((x) => x.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
