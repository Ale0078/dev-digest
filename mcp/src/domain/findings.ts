import { truncationHint } from './messages.js';
import type { Finding, Review, Severity } from './types.js';

/** One result (structuredContent + text mirror) stays under this many characters (C13, ~6k tokens). */
export const RESULT_CAP_CHARS = 24_000;
const WHY_MAX = 160;
const SUMMARY_MAX = 300;

export type ResponseFormat = 'concise' | 'detailed';

export interface FindingOut {
  severity: Severity;
  category: string;
  title: string;
  file: string;
  line: number;
  end_line: number;
  why: string;
  // detailed mode only
  rationale?: string;
  suggestion?: string | null;
  confidence?: number;
  status?: 'open' | 'accepted' | 'dismissed';
}

export interface ReviewOut {
  agent: string | null;
  run_id: string | null;
  verdict: string | null;
  score: number | null;
  summary: string;
  counts: { critical: number; warning: number; suggestion: number };
  findings: FindingOut[];
  omitted: number;
}

const RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

/**
 * Keep only each agent's newest review (rows must be newest-first); reviews without
 * an agent stand on their own. Same semantics as `latestReviewPerAgent` in
 * server/src/modules/pulls/status.ts (third implementation, fourth consumer: server
 * `pulls/status.ts`, client `findings-summary/helpers.ts`, and this one; smart-diff
 * reuses the server copy; change them together).
 */
export function latestReviewPerAgent<T extends { id: string; agent_id: string | null }>(rowsNewestFirst: T[]): T[] {
  const seen = new Set<string>();
  return rowsNewestFirst.filter((r) => {
    const key = r.agent_id ?? r.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Completed reviews only (`kind === 'review'`; `summary` rows are not agent verdicts), latest per agent. */
export function latestReviews(reviewsNewestFirst: Review[]): Review[] {
  return latestReviewPerAgent(reviewsNewestFirst.filter((r) => r.kind === 'review'));
}

export function filterBySeverity(findings: Finding[], min: Severity): Finding[] {
  return findings.filter((f) => RANK[f.severity] <= RANK[min]);
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      RANK[a.severity] - RANK[b.severity] || a.file.localeCompare(b.file) || a.start_line - b.start_line,
  );
}

export const cut = (s: string, max: number): string => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
};

export function toFindingOut(f: Finding, format: ResponseFormat): FindingOut {
  const base: FindingOut = {
    severity: f.severity,
    category: f.category,
    title: f.title,
    file: f.file,
    line: f.start_line,
    end_line: f.end_line,
    why: cut(f.rationale, WHY_MAX),
  };
  if (format === 'concise') return base;
  return {
    ...base,
    rationale: f.rationale,
    suggestion: f.suggestion,
    confidence: f.confidence,
    status: f.accepted_at ? 'accepted' : f.dismissed_at ? 'dismissed' : 'open',
  };
}

export interface ReviewOutOptions {
  minSeverity: Severity;
  limit: number;
  format: ResponseFormat;
}

/** `counts` describe the whole review; `findings` are filtered, sorted and limited; `omitted` = filtered but not shown. */
export function toReviewOut(r: Review, opts: ReviewOutOptions): ReviewOut {
  const counts = { critical: 0, warning: 0, suggestion: 0 };
  for (const f of r.findings) {
    if (f.severity === 'CRITICAL') counts.critical += 1;
    else if (f.severity === 'WARNING') counts.warning += 1;
    else counts.suggestion += 1;
  }
  const filtered = sortFindings(filterBySeverity(r.findings, opts.minSeverity));
  const shown = filtered.slice(0, opts.limit);
  return {
    agent: r.agent_name,
    run_id: r.run_id,
    verdict: r.verdict,
    score: r.score,
    summary: cut(r.summary ?? '', SUMMARY_MAX),
    counts,
    findings: shown.map((f) => toFindingOut(f, opts.format)),
    omitted: filtered.length - shown.length,
  };
}

/** Compact text mirror of one review: a header line, then one line per finding. */
export function formatReviewText(r: ReviewOut): string {
  const head = [
    r.agent ?? 'review',
    r.verdict ?? 'no verdict',
    r.score === null ? 'no score' : `score ${r.score}`,
    `${r.counts.critical} critical, ${r.counts.warning} warning, ${r.counts.suggestion} suggestion`,
  ].join(' · ');
  const lines = r.findings.map((f) => `- [${f.severity}] ${f.file}:${f.line} ${f.title} — ${f.why}`);
  return [head, ...(r.summary ? [r.summary] : []), ...lines].join('\n');
}

export function formatReviewsText(rs: ReviewOut[], hint?: string): string {
  return [...rs.map(formatReviewText), ...(hint ? [hint] : [])].join('\n\n');
}

/** Size of what a tool will actually send: structuredContent JSON + the text mirror (summary line included). */
export const measure = (out: { reviews: ReviewOut[] } & Record<string, unknown>): number =>
  JSON.stringify(out).length + formatReviewsText(out.reviews).length;

export interface Capped {
  reviews: ReviewOut[];
  /** Findings dropped by the cap (beyond the per-review `limit`). */
  dropped: number;
  /** Findings that were eligible before capping. */
  total: number;
  /** Set when the cap dropped anything. */
  hint?: string;
}

/**
 * Cut from the end (lowest severity first, across reviews) until `size(reviews)` is
 * within `cap`. Binary search over "keep the first k findings" in global priority
 * order, so a 500-finding review costs ~10 measurements, not 500.
 */
export function capResult(
  reviews: ReviewOut[],
  size: (rs: ReviewOut[]) => number,
  cap: number = RESULT_CAP_CHARS,
): Capped {
  const order: { review: number; index: number }[] = [];
  reviews.forEach((r, ri) => r.findings.forEach((_, fi) => order.push({ review: ri, index: fi })));
  order.sort((a, b) => {
    const sa = RANK[reviews[a.review]!.findings[a.index]!.severity];
    const sb = RANK[reviews[b.review]!.findings[b.index]!.severity];
    return sa - sb || a.review - b.review || a.index - b.index;
  });
  const total = order.length;

  const build = (k: number): ReviewOut[] => {
    const keep = new Set(order.slice(0, k).map((o) => `${o.review}:${o.index}`));
    return reviews.map((r, ri) => {
      const findings = r.findings.filter((_, fi) => keep.has(`${ri}:${fi}`));
      return { ...r, findings, omitted: r.omitted + (r.findings.length - findings.length) };
    });
  };

  if (size(reviews) <= cap) return { reviews, dropped: 0, total };
  let lo = 0;
  let hi = total; // size(build(total)) is over the cap; find the largest k that fits
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (size(build(mid)) <= cap) lo = mid;
    else hi = mid - 1;
  }
  return { reviews: shrinkToFit(build(lo), size, cap), dropped: total - lo, total, hint: truncationHint(lo, total) };
}

/** Even with no findings the result can be too big (huge summaries): halve summaries, then drop trailing reviews. */
function shrinkToFit(reviews: ReviewOut[], size: (rs: ReviewOut[]) => number, cap: number): ReviewOut[] {
  let rs = reviews;
  for (let max = 300; size(rs) > cap && max > 0; max = Math.floor(max / 2)) {
    rs = rs.map((r) => ({ ...r, summary: r.summary.length > max ? cut(r.summary, max) : r.summary }));
  }
  while (size(rs) > cap && rs.length > 1) rs = rs.slice(0, -1);
  return rs;
}
