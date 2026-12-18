/* Disagreements/helpers.ts — groups the findings of the done lanes by overlapping location
   (pure; NFR-11: no contract, no server round trip). */
import type { FindingRecord } from "@devdigest/shared";
import { laneStatus, type Lane } from "../../helpers";

export type CellState = "flagged" | "did_not_flag" | "did_not_run" | "running";

export interface Cell {
  runId: string;
  agentName: string | null;
  state: CellState;
  severity?: string;
  title?: string;
}

export interface Group {
  file: string;
  start: number;
  end: number;
  severity: string;
  title: string;
  cells: Cell[];
}

const RANK: Record<string, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };
export const severityRank = (s: string): number => RANK[s] ?? 0;

function byName(a: Lane, b: Lane): number {
  const x = a.run.agent_name;
  const y = b.run.agent_name;
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  return x.localeCompare(y);
}

interface Item {
  f: FindingRecord;
  runId: string;
}

// The most severe finding wins; on a tie the earlier item (agents are in name order) does.
function top(items: Item[]): Item {
  return items.reduce((best, it) => (severityRank(it.f.severity) > severityRank(best.f.severity) ? it : best));
}

export function groupFindings(input: Lane[]): Group[] {
  const lanes = [...input].sort(byName);
  const items: Item[] = lanes
    .filter((l) => laneStatus(l.run) === "done")
    .flatMap((l) => l.findings.map((f) => ({ f, runId: l.run.run_id })));

  const byFile = new Map<string, Item[]>();
  for (const it of items) byFile.set(it.f.file, [...(byFile.get(it.f.file) ?? []), it]);

  const clusters: { file: string; start: number; end: number; items: Item[] }[] = [];
  for (const [file, list] of byFile) {
    const sorted = [...list].sort((a, b) => a.f.start_line - b.f.start_line);
    let cur: (typeof clusters)[number] | null = null;
    for (const it of sorted) {
      if (cur && it.f.start_line <= cur.end) {
        cur.items.push(it);
        cur.end = Math.max(cur.end, it.f.end_line);
      } else {
        cur = { file, start: it.f.start_line, end: it.f.end_line, items: [it] };
        clusters.push(cur);
      }
    }
  }

  const groups: Group[] = clusters.map((c) => {
    const head = top(c.items);
    const cells: Cell[] = lanes.map((l) => {
      const base = { runId: l.run.run_id, agentName: l.run.agent_name };
      const status = laneStatus(l.run);
      if (status === "running") return { ...base, state: "running" as const };
      if (status !== "done") return { ...base, state: "did_not_run" as const };
      const own = c.items.filter((it) => it.runId === l.run.run_id);
      if (own.length === 0) return { ...base, state: "did_not_flag" as const };
      const best = top(own);
      return { ...base, state: "flagged" as const, severity: best.f.severity, title: best.f.title };
    });
    return { file: c.file, start: c.start, end: c.end, severity: head.f.severity, title: head.f.title, cells };
  });

  return groups.sort(
    (a, b) => severityRank(b.severity) - severityRank(a.severity) || a.file.localeCompare(b.file) || a.start - b.start,
  );
}

/** A conflict: a done agent missed the location, or the flagging agents disagree on severity. */
export function isConflict(g: Group): boolean {
  if (g.cells.some((c) => c.state === "did_not_flag")) return true;
  const sev = new Set(g.cells.filter((c) => c.state === "flagged").map((c) => c.severity));
  return sev.size > 1;
}
