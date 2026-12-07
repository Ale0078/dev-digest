import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { GRAPH_GEOMETRY } from "./constants";
import { cronLabel, isCapped, jobKind, layoutBlastGraph, reasonKey, shortDate, showResync } from "./helpers";

const caller = (name: string, file: string, endpoints: string[] = [], crons: string[] = []) => ({
  name,
  file,
  line: 1,
  endpoints,
  crons,
});
const blast = (downstream: BlastRadius["downstream"]): BlastRadius => ({
  changed_symbols: [],
  downstream,
  summary: "",
  stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  degraded: false,
  reason: null,
  indexed_sha: null,
  limits: { max_callers_per_symbol: 5, bfs_depth: 1 },
});

describe("layoutBlastGraph", () => {
  it("lays out symbols, deduped callers, endpoints and crons with edges", () => {
    const shared = caller("route", "a.ts", ["GET /a"], ["0 * * * *"]);
    const out = layoutBlastGraph(
      blast([
        { symbol: "A", callers: [shared, shared], endpoints_affected: ["GET /a"], crons_affected: ["0 * * * *"] },
        { symbol: "B", callers: [shared], endpoints_affected: ["GET /a"], crons_affected: ["0 * * * *"] },
      ]),
      GRAPH_GEOMETRY,
    );
    const byCol = (c: number) => out.nodes.filter((n) => n.col === c).length;
    expect([byCol(0), byCol(1), byCol(2)]).toEqual([2, 1, 2]);
    // A->caller, B->caller, caller->endpoint, caller->cron
    expect(out.edges).toHaveLength(4);
    expect(out.edges[0]!.d).toMatch(/^M[\d.]+,[\d.]+ C/);
    expect(out.width).toBeGreaterThan(0);
    expect(out.height).toBeGreaterThan(0);
  });

  it("is empty without callers", () => {
    expect(layoutBlastGraph(blast([]), GRAPH_GEOMETRY).nodes).toEqual([]);
  });
});

describe("rules", () => {
  it("showResync only for index problems", () => {
    expect(showResync("index_partial")).toBe(true);
    expect(showResync("index_failed")).toBe(true);
    expect(showResync("no_data")).toBe(true);
    expect(showResync("flag_off")).toBe(false);
    expect(showResync("repo_too_large")).toBe(false);
    expect(showResync(null)).toBe(false);
  });
  it("reasonKey / isCapped / shortDate", () => {
    expect(reasonKey("no_data")).toBe("degraded.reason.no_data");
    expect(isCapped(5, 5)).toBe(true);
    expect(isCapped(4, 5)).toBe(false);
    expect(shortDate("2026-03-01T10:00:00Z")).toBe("2026-03-01");
    expect(shortDate("nope")).toBe("nope");
  });
});

describe("cronLabel / jobKind", () => {
  it("labels the common expressions", () => {
    expect(cronLabel("0 * * * *")).toEqual({ key: "hourly", values: {} });
    expect(cronLabel("*/15 * * * *")).toEqual({ key: "everyMinutes", values: { n: 15 } });
    expect(cronLabel("0 3 * * *")).toEqual({ key: "daily", values: {} });
    expect(cronLabel("0 3 * * 1")).toEqual({ key: "weekly", values: {} });
  });
  it("returns null for anything else", () => {
    expect(cronLabel("5 4 * * *")).toBeNull();
    expect(cronLabel("*/0 * * * *")).toBeNull();
    expect(cronLabel("0 24 * * *")).toBeNull();
    expect(cronLabel("0 3 * * 7")).toBeNull();
    expect(cronLabel("job:queue")).toBeNull();
  });
  it("jobKind extracts the kind of a job marker", () => {
    expect(jobKind("job:queue")).toBe("queue");
    expect(jobKind("0 * * * *")).toBeNull();
  });
});
