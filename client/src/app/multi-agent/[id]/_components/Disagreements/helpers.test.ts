import { describe, it, expect } from "vitest";
import type { FindingRecord, RunSummary } from "@devdigest/shared";
import type { Lane } from "../../helpers";
import { groupFindings, isConflict } from "./helpers";

const fnd = (id: string, file: string, s: number, e: number, severity: string, title = "t" + id): FindingRecord =>
  ({ id, file, start_line: s, end_line: e, severity, title }) as FindingRecord;
const lane = (name: string, status: string, findings: FindingRecord[] = []): Lane => ({
  run: { run_id: "r-" + name, agent_name: name, status } as RunSummary,
  review: null,
  findings,
});

describe("groupFindings", () => {
  it("merges overlapping and touching ranges per file (inclusive) into one group", () => {
    const groups = groupFindings([
      lane("A", "done", [fnd("1", "x.ts", 10, 12, "WARNING")]),
      lane("B", "done", [fnd("2", "x.ts", 12, 15, "WARNING"), fnd("3", "x.ts", 15, 16, "WARNING")]),
    ]);
    // Expected: 10-12, 12-15 and 15-16 chain into one 10-16 group.
    expect(groups).toHaveLength(1);
    expect([groups[0]!.start, groups[0]!.end]).toEqual([10, 16]);
  });

  it("keeps separated ranges and different files apart", () => {
    const groups = groupFindings([
      lane("A", "done", [fnd("1", "x.ts", 1, 2, "WARNING"), fnd("2", "x.ts", 5, 6, "WARNING"), fnd("3", "y.ts", 1, 2, "WARNING")]),
    ]);
    // Expected: three groups.
    expect(groups).toHaveLength(3);
  });

  it("builds one cell per lane in name order: flagged, did_not_flag, did_not_run, running", () => {
    const groups = groupFindings([
      lane("D", "running"),
      lane("C", "failed"),
      lane("B", "done"),
      lane("A", "done", [fnd("1", "x.ts", 1, 1, "CRITICAL", "SQLi")]),
    ]);
    // Expected: lanes A, B, C, D with these states.
    expect(groups[0]!.cells.map((c) => [c.agentName, c.state])).toEqual([
      ["A", "flagged"],
      ["B", "did_not_flag"],
      ["C", "did_not_run"],
      ["D", "running"],
    ]);
    // Expected: the flagged cell carries severity and title.
    expect(groups[0]!.cells[0]).toMatchObject({ severity: "CRITICAL", title: "SQLi" });
  });

  it("ignores findings of lanes that are not done", () => {
    const groups = groupFindings([lane("A", "failed", [fnd("1", "x.ts", 1, 1, "CRITICAL")])]);
    // Expected: no groups.
    expect(groups).toEqual([]);
  });

  it("titles a group by its max severity, tie to the first agent by name", () => {
    const g = groupFindings([
      lane("B", "done", [fnd("2", "x.ts", 1, 1, "WARNING", "from B")]),
      lane("A", "done", [fnd("1", "x.ts", 1, 1, "WARNING", "from A")]),
    ])[0]!;
    // Expected: tie on WARNING → agent A's title.
    expect(g.title).toBe("from A");
    const g2 = groupFindings([
      lane("A", "done", [fnd("1", "x.ts", 1, 1, "SUGGESTION", "low")]),
      lane("B", "done", [fnd("2", "x.ts", 1, 1, "CRITICAL", "high")]),
    ])[0]!;
    // Expected: the higher severity wins over name order.
    expect([g2.severity, g2.title]).toEqual(["CRITICAL", "high"]);
  });

  it("orders groups by severity, then file, then start", () => {
    const groups = groupFindings([
      lane("A", "done", [
        fnd("1", "b.ts", 1, 1, "WARNING"),
        fnd("2", "a.ts", 9, 9, "WARNING"),
        fnd("3", "a.ts", 1, 1, "WARNING"),
        fnd("4", "z.ts", 1, 1, "CRITICAL"),
      ]),
    ]);
    // Expected: critical first, then a.ts:1, a.ts:9, b.ts:1.
    expect(groups.map((g) => `${g.file}:${g.start}`)).toEqual(["z.ts:1", "a.ts:1", "a.ts:9", "b.ts:1"]);
  });
});

describe("isConflict", () => {
  it("is a conflict when a done agent did not flag the location", () => {
    const g = groupFindings([lane("A", "done", [fnd("1", "x.ts", 1, 1, "WARNING")]), lane("B", "done")])[0]!;
    // Expected: B is done and silent → conflict.
    expect(isConflict(g)).toBe(true);
  });

  it("is a conflict when flagging agents disagree on severity", () => {
    const g = groupFindings([
      lane("A", "done", [fnd("1", "x.ts", 1, 1, "WARNING")]),
      lane("B", "done", [fnd("2", "x.ts", 1, 1, "CRITICAL")]),
    ])[0]!;
    // Expected: two distinct severities → conflict.
    expect(isConflict(g)).toBe(true);
  });

  it("is not a conflict when all done agents flag with the same severity", () => {
    const g = groupFindings([
      lane("A", "done", [fnd("1", "x.ts", 1, 1, "WARNING")]),
      lane("B", "done", [fnd("2", "x.ts", 1, 1, "WARNING")]),
      lane("C", "failed"),
    ])[0]!;
    // Expected: agreement; a failed lane does not count.
    expect(isConflict(g)).toBe(false);
  });

  it("is never a conflict for a single-agent run", () => {
    const g = groupFindings([lane("A", "done", [fnd("1", "x.ts", 1, 4, "WARNING"), fnd("2", "x.ts", 3, 6, "CRITICAL")])])[0]!;
    // Expected: one lane, one cell severity (its max) → no conflict.
    expect(isConflict(g)).toBe(false);
  });
});
