import type { BlastDegradedReason, BlastRadius } from "@devdigest/shared";
import type { GraphGeometry } from "./constants";

export type GraphNodeKind = "symbol" | "caller" | "endpoint" | "cron";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  col: 0 | 1 | 2;
  label: string;
  x: number;
  y: number;
}
export interface GraphEdge {
  from: string;
  to: string;
  d: string;
}
export interface GraphLayout {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
}

/** Reasons for which a Resync can plausibly help (the index is missing/incomplete/broken). */
const RESYNC_REASONS: readonly BlastDegradedReason[] = ["index_partial", "index_failed", "no_data"];

export function showResync(reason: BlastDegradedReason | null): boolean {
  return reason !== null && RESYNC_REASONS.includes(reason);
}

/** i18n key suffix for the degraded badge. */
export function reasonKey(reason: BlastDegradedReason): `degraded.reason.${BlastDegradedReason}` {
  return `degraded.reason.${reason}`;
}

/** True when the server-side cap cut this symbol's callers (limit comes from the response). */
export function isCapped(callerCount: number, limit: number): boolean {
  return callerCount >= limit;
}

/** 3-column layout: symbols -> callers -> endpoints/crons, cubic-Bezier edges. */
export function layoutBlastGraph(blast: BlastRadius, g: GraphGeometry): GraphLayout {
  const nodes = new Map<string, GraphNode>();
  const counts = [0, 0, 0];
  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];

  const node = (id: string, kind: GraphNodeKind, col: 0 | 1 | 2, label: string): GraphNode => {
    const existing = nodes.get(id);
    if (existing) return existing;
    const n: GraphNode = {
      id,
      kind,
      col,
      label,
      x: g.colX[col],
      y: g.padY + counts[col]! * (g.nodeH + g.gapY),
    };
    counts[col]!++;
    nodes.set(id, n);
    return n;
  };
  const edge = (a: GraphNode, b: GraphNode) => {
    const key = `${a.id}>${b.id}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const x1 = a.x + g.nodeW;
    const y1 = a.y + g.nodeH / 2;
    const x2 = b.x;
    const y2 = b.y + g.nodeH / 2;
    const mx = (x1 + x2) / 2;
    edges.push({ from: a.id, to: b.id, d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` });
  };

  for (const d of blast.downstream) {
    const sym = node(`s:${d.symbol}`, "symbol", 0, d.symbol);
    for (const c of d.callers) {
      const caller = node(`c:${c.file}|${c.name}`, "caller", 1, c.name);
      edge(sym, caller);
      for (const e of c.endpoints) edge(caller, node(`e:${e}`, "endpoint", 2, e));
      for (const k of c.crons) edge(caller, node(`k:${k}`, "cron", 2, k));
    }
  }

  const rows = Math.max(...counts, 0);
  return {
    nodes: [...nodes.values()],
    edges,
    width: g.colX[2] + g.nodeW + g.padX,
    height: g.padY * 2 + Math.max(rows, 1) * (g.nodeH + g.gapY) - g.gapY,
  };
}

/** YYYY-MM-DD from an ISO timestamp (locale-independent); the input itself when unparsable. */
export function shortDate(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : new Date(t).toISOString().slice(0, 10);
}

export type CronLabelKey = "hourly" | "everyMinutes" | "daily" | "weekly";
export interface CronLabel {
  key: CronLabelKey;
  values: { n?: number };
}

const HOUR = "(?:\\d|1\\d|2[0-3])";
const CRON_HOURLY = /^0 \* \* \* \*$/;
const CRON_EVERY_MIN = /^\*\/(\d+) \* \* \* \*$/;
const CRON_DAILY = new RegExp(`^0 ${HOUR} \\* \\* \\*$`);
const CRON_WEEKLY = new RegExp(`^0 ${HOUR} \\* \\* [0-6]$`);

/** Human label (i18n key under `cron.*` + values) for the common cron expressions; null otherwise. */
export function cronLabel(expr: string): CronLabel | null {
  const e = expr.trim();
  if (CRON_HOURLY.test(e)) return { key: "hourly", values: {} };
  const every = CRON_EVERY_MIN.exec(e);
  if (every && Number(every[1]) >= 1) return { key: "everyMinutes", values: { n: Number(every[1]) } };
  if (CRON_DAILY.test(e)) return { key: "daily", values: {} };
  if (CRON_WEEKLY.test(e)) return { key: "weekly", values: {} };
  return null;
}

/** `<kind>` of an indexer `job:<kind>` marker, null for a real cron expression. */
export function jobKind(value: string): string | null {
  return value.startsWith("job:") ? value.slice(4) : null;
}
