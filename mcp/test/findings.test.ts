import { describe, expect, it } from 'vitest';
import {
  RESULT_CAP_CHARS,
  capResult,
  filterBySeverity,
  formatReviewsText,
  latestReviewPerAgent,
  latestReviews,
  measure,
  sortFindings,
  toFindingOut,
  toReviewOut,
  type ReviewOut,
} from '../src/domain/findings.js';
import { finding, review } from './helpers/fake-port.js';

describe('latestReviewPerAgent (mirrors server/test/pulls-status.test.ts)', () => {
  it('keeps the first (newest) review per agent; agent-less reviews stay separate', () => {
    const rows = [
      { id: 'r3', agent_id: 'general' },
      { id: 'r2', agent_id: 'security' },
      { id: 'r1', agent_id: 'general' },
      { id: 'r0', agent_id: null },
      { id: 'rx', agent_id: null },
    ];
    expect(latestReviewPerAgent(rows).map((r) => r.id)).toEqual(['r3', 'r2', 'r0', 'rx']);
  });

  it('latestReviews ignores non-"review" kinds before picking the newest per agent', () => {
    const rows = [
      review({ id: 's', kind: 'summary', agent_id: 'a1' }),
      review({ id: 'new', agent_id: 'a1' }),
      review({ id: 'old', agent_id: 'a1' }),
    ];
    expect(latestReviews(rows).map((r) => r.id)).toEqual(['new']);
  });
});

describe('severity filter and sort', () => {
  const fs = [
    finding({ id: '1', severity: 'SUGGESTION', file: 'a.ts', start_line: 1 }),
    finding({ id: '2', severity: 'CRITICAL', file: 'z.ts', start_line: 9 }),
    finding({ id: '3', severity: 'CRITICAL', file: 'b.ts', start_line: 5 }),
    finding({ id: '4', severity: 'WARNING', file: 'b.ts', start_line: 2 }),
    finding({ id: '5', severity: 'CRITICAL', file: 'b.ts', start_line: 1 }),
  ];
  it('sorts by severity, then file, then line', () => {
    expect(sortFindings(fs).map((f) => f.id)).toEqual(['5', '3', '2', '4', '1']);
  });
  it('filters by minimum severity', () => {
    expect(filterBySeverity(fs, 'WARNING').map((f) => f.id).sort()).toEqual(['2', '3', '4', '5']);
    expect(filterBySeverity(fs, 'CRITICAL')).toHaveLength(3);
    expect(filterBySeverity(fs, 'SUGGESTION')).toHaveLength(5);
  });
});

describe('toFindingOut / toReviewOut', () => {
  const long = finding({ rationale: 'x'.repeat(500), suggestion: 'fix', accepted_at: '2026-01-01' });
  it('concise: why is <= 160 chars with an ellipsis and no detailed fields', () => {
    const o = toFindingOut(long, 'concise');
    expect(o.why.length).toBeLessThanOrEqual(160);
    expect(o.why.endsWith('…')).toBe(true);
    expect(o).not.toHaveProperty('rationale');
    expect(o.line).toBe(10);
  });
  it('detailed: adds rationale, suggestion, confidence and status', () => {
    const o = toFindingOut(long, 'detailed');
    expect(o).toMatchObject({ rationale: long.rationale, suggestion: 'fix', confidence: 0.9, status: 'accepted' });
    expect(toFindingOut(finding({ dismissed_at: 'x' }), 'detailed').status).toBe('dismissed');
    expect(toFindingOut(finding(), 'detailed').status).toBe('open');
  });
  it('counts cover the whole review; limit/filter only shrink findings and set omitted', () => {
    const r = review({ findings: [finding({ id: 'a', severity: 'CRITICAL' }), finding({ id: 'b' }), finding({ id: 'c', severity: 'SUGGESTION' })], summary: 's'.repeat(400) });
    const o = toReviewOut(r, { minSeverity: 'WARNING', limit: 1, format: 'concise' });
    expect(o.counts).toEqual({ critical: 1, warning: 1, suggestion: 1 });
    expect(o.findings).toHaveLength(1);
    expect(o.findings[0]?.severity).toBe('CRITICAL');
    expect(o.omitted).toBe(1);
    expect(o.summary.length).toBeLessThanOrEqual(300);
  });
  it('text mirror: header then one line per finding', () => {
    const o = toReviewOut(review({ summary: null }), { minSeverity: 'SUGGESTION', limit: 20, format: 'concise' });
    expect(formatReviewsText([o])).toBe(
      'General Reviewer · request_changes · score 41 · 0 critical, 1 warning, 0 suggestion\n- [WARNING] src/a.ts:10 A finding — Because it breaks.',
    );
  });
});

describe('capResult', () => {
  const many = Array.from({ length: 500 }, (_, i) =>
    finding({ id: `f${i}`, severity: i < 5 ? 'CRITICAL' : i % 2 ? 'WARNING' : 'SUGGESTION', rationale: 'r'.repeat(2048), file: `f${i}.ts` }),
  );
  const out: ReviewOut = toReviewOut(review({ findings: many }), { minSeverity: 'SUGGESTION', limit: 1000, format: 'detailed' });
  const size = (rs: ReviewOut[]) => measure({ repo: 'a/b', pr: 1, running: [], hint: 'x'.repeat(160), reviews: rs });

  it('500 findings with 2 KB rationales fit the cap, keep CRITICAL first, report omitted and a hint', () => {
    expect(size([out])).toBeGreaterThan(RESULT_CAP_CHARS);
    const c = capResult([out], size);
    expect(size(c.reviews)).toBeLessThanOrEqual(RESULT_CAP_CHARS);
    expect(c.dropped).toBeGreaterThan(0);
    expect(c.reviews[0]?.omitted).toBe(c.dropped);
    expect(c.hint).toMatch(/^Showing \d+ of 500 findings\. Narrow the query: get_findings\(repo, pr, agent, min_severity='WARNING', limit=10\)\.$/);
    const kept = c.reviews[0]!.findings;
    expect(kept.filter((f) => f.severity === 'CRITICAL')).toHaveLength(5);
    // anything dropped is not more severe than anything kept
    expect(kept.some((f) => f.severity === 'SUGGESTION') && kept.every((f) => f.severity !== 'WARNING')).toBe(false);
  });

  it('guarantees the cap even with zero findings: oversized summaries are shortened', () => {
    const huge = { ...toReviewOut(review({ findings: [] }), { minSeverity: 'SUGGESTION', limit: 20, format: 'concise' }), summary: 's'.repeat(30_000) };
    const c = capResult([huge, { ...huge }], size);
    expect(size(c.reviews)).toBeLessThanOrEqual(RESULT_CAP_CHARS);
    expect(c.reviews.length).toBeGreaterThanOrEqual(1);
  });

  it('the summary line of the text mirror counts toward the size', () => {
    const o = toReviewOut(review({ summary: 'x'.repeat(300) }), { minSeverity: 'SUGGESTION', limit: 20, format: 'concise' });
    const withSummary = size([o]);
    const without = size([{ ...o, summary: '' }]);
    expect(withSummary - without).toBeGreaterThanOrEqual(600); // once in JSON, once in text
  });

  it('under the cap: untouched, no hint', () => {
    const small = toReviewOut(review(), { minSeverity: 'SUGGESTION', limit: 20, format: 'concise' });
    const c = capResult([small], size);
    expect(c.hint).toBeUndefined();
    expect(c.dropped).toBe(0);
  });
});
