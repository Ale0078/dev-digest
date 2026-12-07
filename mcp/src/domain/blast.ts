import { RESULT_CAP_CHARS } from './findings.js';
import { blastDegradedHint, blastTruncationHint } from './messages.js';
import type { BlastMap } from './types.js';

/** What `get_blast_radius` returns: the API map (downstream untouched, same as the UI) plus context. */
export interface BlastOut {
  repo: string;
  pr: number;
  summary: string;
  stats: BlastMap['stats'];
  degraded: boolean;
  reason: BlastMap['reason'];
  indexed_sha: string | null;
  changed_symbols: BlastMap['changed_symbols'];
  downstream: BlastMap['downstream'];
  /** Symbols with callers that are not shown (size cap). */
  omitted: number;
  hint?: string;
}

export function toBlastOut(map: BlastMap, repo: string, pr: number): BlastOut {
  return {
    repo,
    pr,
    summary: map.summary,
    stats: map.stats,
    degraded: map.degraded,
    reason: map.reason,
    indexed_sha: map.indexed_sha,
    changed_symbols: map.changed_symbols,
    downstream: map.downstream,
    omitted: 0,
    ...(map.degraded && map.reason ? { hint: blastDegradedHint(map.reason) } : {}),
  };
}

/** Plain-text mirror of the structured result (for clients that read only `content`). */
export function formatBlastText(out: BlastOut): string {
  const lines = [out.summary];
  for (const d of out.downstream) {
    const n = d.callers.length;
    const callers = d.callers.map((c) => `${c.file}:${c.line} ${c.name}`).join(', ');
    const parts = [`- ${d.symbol} (${n} ${n === 1 ? 'caller' : 'callers'}): ${callers}`];
    if (d.endpoints_affected.length > 0) parts.push(`endpoints: ${d.endpoints_affected.join(', ')}`);
    if (d.crons_affected.length > 0) parts.push(`crons: ${d.crons_affected.join(', ')}`);
    lines.push(parts.join('; '));
  }
  if (out.hint) lines.push(out.hint);
  return lines.join('\n');
}

/** Size of what the tool will send: structuredContent JSON + the text mirror. */
export const measureBlast = (out: BlastOut): number => JSON.stringify(out).length + formatBlastText(out).length;

/**
 * Drop `downstream` entries from the end (lowest rank; the API sorts by rank) until
 * `measure(out)` fits `cap`. Binary search over "keep the first k entries".
 */
export function capBlast(
  out: BlastOut,
  measure: (o: BlastOut) => number = measureBlast,
  cap: number = RESULT_CAP_CHARS,
): BlastOut {
  if (measure(out) <= cap) return out;
  const total = out.downstream.length;
  const build = (k: number): BlastOut => ({
    ...out,
    downstream: out.downstream.slice(0, k),
    omitted: total - k,
    hint: [out.hint, blastTruncationHint(k, total)].filter(Boolean).join(' '),
  });
  let lo = 0;
  let hi = total - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(build(mid)) <= cap) lo = mid;
    else hi = mid - 1;
  }
  return build(lo);
}
