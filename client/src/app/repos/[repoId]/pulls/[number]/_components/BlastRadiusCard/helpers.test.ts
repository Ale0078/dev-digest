import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { GRAPH_GEOMETRY } from "./constants";
import { isCapped, layoutBlastGraph, reasonKey, shortDate, showResync } from "./helpers";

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
