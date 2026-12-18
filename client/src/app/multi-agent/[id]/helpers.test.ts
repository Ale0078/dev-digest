import { describe, it, expect } from "vitest";
import type { ReviewRecord, RunSummary } from "@devdigest/shared";
import { laneStatus, laneTone, toLanes } from "./helpers";

const run = (id: string, status: string): RunSummary =>
  ({ run_id: id, agent_id: "a" + id, agent_name: "Agent " + id, status }) as RunSummary;
const review = (id: string, runId: string | null, kind: "review" | "summary" = "review"): ReviewRecord =>
  ({ id, run_id: runId, kind, findings: [{ id: "f" + id }] }) as unknown as ReviewRecord;

describe("toLanes", () => {
  it("pairs each run with its review by run_id and keeps the run order", () => {
    const out = toLanes([run("r2", "done"), run("r1", "done")], [review("v1", "r1"), review("v2", "r2")]);
    // Expected: order follows the runs; each lane gets the review of its own run.
    expect(out.map((l) => [l.run.run_id, l.review?.id])).toEqual([["r2", "v2"], ["r1", "v1"]]);
    // Expected: findings come from the paired review.
    expect(out[0]!.findings.map((f) => f.id)).toEqual(["fv2"]);
  });

  it("gives a lane without a review null and no findings (running or failed)", () => {
    const out = toLanes([run("r1", "running")], [review("v9", "other")]);
    // Expected: no review, empty findings.
    expect(out[0]).toMatchObject({ review: null, findings: [] });
  });

  it("prefers the review over the summary of the same run", () => {
    const out = toLanes([run("r1", "done")], [review("s", "r1", "summary"), review("v", "r1", "review")]);
    // Expected: the kind=review record is chosen.
    expect(out[0]!.review?.id).toBe("v");
  });
});

describe("laneStatus", () => {
  it("maps known statuses and everything else to other", () => {
    // Expected: known values pass through; null/unknown become "other".
    expect(laneStatus({ status: "failed" })).toBe("failed");
    expect(laneStatus({ status: null })).toBe("other");
    expect(laneStatus({ status: "queued" })).toBe("other");
  });
});

describe("laneTone", () => {
  it("picks a tone from the agent name, else a palette colour by position", () => {
    // Expected: keyword match wins regardless of position.
    expect(laneTone("Security Reviewer", 3)).toEqual({ color: "var(--crit)", icon: "Shield" });
    expect(laneTone("Performance Reviewer", 0).icon).toBe("Zap");
    // Expected: no keyword (or deleted agent) → Cpu icon, colour cycles with the index.
    expect(laneTone("General Reviewer", 0)).toEqual({ color: "var(--accent)", icon: "Cpu" });
    expect(laneTone(null, 1).color).toBe("#a78bfa");
  });
});
