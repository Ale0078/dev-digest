/**
 * Pure mapping: facade `BlastResult` (flat caller rows) -> `BlastRadius`
 * contract (callers grouped under their changed symbol). No I/O, no clock.
 */
import type {
  BlastCaller,
  BlastDegradedReason,
  BlastLimits,
  BlastRadius,
  DownstreamImpact,
} from '@devdigest/shared';
import type { BlastCallerRow, BlastResult } from '../repo-intel/types.js';

export interface MapCtx {
  indexedSha: string | null;
  limits: BlastLimits;
}

const uniqSorted = (xs: readonly string[]): string[] => [...new Set(xs)].sort();

const pl = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

export function buildSummary(
  stats: BlastRadius['stats'],
  downstreamCount: number,
  reason: BlastDegradedReason | null,
): string {
  let base: string;
  if (stats.symbols === 0) base = 'No symbols declared in the changed files.';
  else if (downstreamCount === 0) base = `${pl(stats.symbols, 'changed symbol')}, no downstream callers found.`;
  else
    base = `${pl(stats.symbols, 'changed symbol')} · ${pl(stats.callers, 'caller')} · ${pl(stats.endpoints, 'endpoint')} · ${pl(stats.crons, 'cron')}`;
  return reason ? `${base} Index degraded: ${reason}.` : base;
}

export function emptyBlast(reason: BlastDegradedReason | null, limits: BlastLimits): BlastRadius {
  return {
    changed_symbols: [],
    downstream: [],
    summary: reason ? `Blast radius unavailable: ${reason}.` : buildSummary(
      { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
      0,
      null,
    ),
    stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
    degraded: reason !== null,
    reason,
    indexed_sha: null,
    limits,
  };
}

export function toBlastRadius(result: BlastResult, ctx: MapCtx): BlastRadius {
  // 1. changed symbols, deduped by name|file, input order.
  const changed: BlastRadius['changed_symbols'] = [];
  const seenSym = new Set<string>();
  const declFilesByName = new Map<string, Set<string>>();
  for (const s of result.changedSymbols) {
    const key = `${s.name}|${s.file}`;
    if (seenSym.has(key)) continue;
    seenSym.add(key);
    changed.push({ name: s.name, file: s.file, kind: s.kind });
    const files = declFilesByName.get(s.name) ?? new Set<string>();
    files.add(s.file);
    declFilesByName.set(s.name, files);
  }

  // 2-3. drop self-references, group by viaSymbol (insertion order).
  const groups = new Map<string, Map<string, BlastCallerRow>>();
  for (const c of result.callers) {
    if (declFilesByName.get(c.viaSymbol)?.has(c.file)) continue;
    const group = groups.get(c.viaSymbol) ?? new Map<string, BlastCallerRow>();
    groups.set(c.viaSymbol, group);
    const key = `${c.file}|${c.symbol}`;
    const prev = group.get(key);
    if (!prev || c.rank > prev.rank) group.set(key, c);
  }

  const facts = result.factsByFile ?? {};
  const built: { impact: DownstreamImpact; rank: number }[] = [];
  for (const [symbol, group] of groups) {
    const rows = [...group.values()]
      .sort((a, b) => b.rank - a.rank || a.file.localeCompare(b.file) || a.line - b.line)
      .slice(0, ctx.limits.max_callers_per_symbol);
    if (rows.length === 0) continue;
    // 4. endpoints/crons come from the source column; never reclassified.
    const callers: BlastCaller[] = rows.map((c) => ({
      name: c.symbol,
      file: c.file,
      line: c.line,
      endpoints: uniqSorted(facts[c.file]?.endpoints ?? []),
      crons: uniqSorted(facts[c.file]?.crons ?? []),
    }));
    built.push({
      rank: Math.max(...rows.map((r) => r.rank)),
      impact: {
        symbol,
        callers,
        endpoints_affected: uniqSorted(callers.flatMap((c) => c.endpoints)),
        crons_affected: uniqSorted(callers.flatMap((c) => c.crons)),
      },
    });
  }

  // 6. rank desc, callers desc, symbol asc.
  built.sort(
    (a, b) =>
      b.rank - a.rank ||
      b.impact.callers.length - a.impact.callers.length ||
      a.impact.symbol.localeCompare(b.impact.symbol),
  );
  const downstream = built.map((b) => b.impact);

  // 7. stats (the UI never recounts).
  const stats = {
    symbols: changed.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: new Set(downstream.flatMap((d) => d.endpoints_affected)).size,
    crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
  };

  const degraded = result.degraded ?? false;
  const reason: BlastDegradedReason | null = degraded ? (result.reason ?? 'no_data') : null;
  return {
    changed_symbols: changed,
    downstream,
    summary: buildSummary(stats, downstream.length, reason),
    stats,
    degraded,
    reason,
    indexed_sha: ctx.indexedSha,
    limits: ctx.limits,
  };
}
