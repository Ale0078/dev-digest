import { describe, it, expect, afterEach } from "vitest";
import {
  LAST_AGENT_SET_KEY,
  configureRunHref,
  fanOutTotal,
  multiRunHref,
  preselectAgentIds,
  readLastAgentSet,
  saveLastAgentSet,
} from "./multi-run";
import { formatCost, formatDuration } from "./format";

afterEach(() => {
  window.localStorage.clear();
});

describe("preselectAgentIds (AC-2)", () => {
  it("restores the stored set limited to enabled agents", () => {
    // Expected: a stored agent that is no longer enabled is dropped.
    expect(preselectAgentIds(["a", "b", "c"], ["b", "x"])).toEqual(["b"]);
  });

  it("selects every enabled agent when nothing is stored", () => {
    // Expected: no stored set → all enabled agents.
    expect(preselectAgentIds(["a", "b"], null)).toEqual(["a", "b"]);
  });

  it("falls back to all enabled when no stored agent is still enabled", () => {
    // Expected: an empty intersection does not leave an empty selection.
    expect(preselectAgentIds(["a", "b"], ["x"])).toEqual(["a", "b"]);
  });
});

describe("readLastAgentSet / saveLastAgentSet", () => {
  it("round-trips a saved set", () => {
    saveLastAgentSet(["a", "b"]);
    // Expected: the saved ids come back unchanged.
    expect(readLastAgentSet()).toEqual(["a", "b"]);
  });

  it("returns null for invalid JSON", () => {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, "{not json");
    // Expected: bad JSON is ignored, not thrown.
    expect(readLastAgentSet()).toBeNull();
  });

  it("returns null when the value is not a string array", () => {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify([1, "a"]));
    // Expected: a mixed array is rejected as a whole.
    expect(readLastAgentSet()).toBeNull();
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify({ a: 1 }));
    // Expected: a non-array is rejected.
    expect(readLastAgentSet()).toBeNull();
  });

  it("returns null when nothing is stored", () => {
    // Expected: missing key → null.
    expect(readLastAgentSet()).toBeNull();
  });
});

describe("fanOutTotal (AC-13)", () => {
  const items = [
    { duration_ms: 8200, cost_usd: 0.06 },
    { duration_ms: 7400, cost_usd: 0.05 },
    { duration_ms: 6900, cost_usd: 0.04 },
    { duration_ms: 7100, cost_usd: 0.05 },
  ];

  it("takes the slowest duration and sums the costs", () => {
    const total = fanOutTotal(items);
    // Expected: max duration 8200 ms.
    expect(total.durationMs).toBe(8200);
    // Expected: summed cost 0.20 (float tolerance).
    expect(total.costUsd).toBeCloseTo(0.2, 10);
    // Expected: rendered through the shared formatters as the spec total.
    expect(`${formatDuration(total.durationMs)} · ${formatCost(total.costUsd)}`).toBe("8.2s · $0.2000");
  });

  it("returns nulls when nothing is known", () => {
    // Expected: all-null input gives null totals (rendered "—").
    expect(fanOutTotal([{ duration_ms: null, cost_usd: null }])).toEqual({ durationMs: null, costUsd: null });
    expect(fanOutTotal([])).toEqual({ durationMs: null, costUsd: null });
  });

  it("ignores unknown values among known ones", () => {
    // Expected: nulls are skipped, not counted as zero.
    expect(fanOutTotal([{ duration_ms: null, cost_usd: 0.1 }, { duration_ms: 1000, cost_usd: null }])).toEqual({
      durationMs: 1000,
      costUsd: 0.1,
    });
  });
});

describe("hrefs", () => {
  it("builds the results and configure addresses", () => {
    // Expected: results page by multi-run id.
    expect(multiRunHref("m1")).toBe("/multi-agent/m1");
    // Expected: configure with and without a PR.
    expect(configureRunHref("p1")).toBe("/multi-agent/new?pr=p1");
    expect(configureRunHref()).toBe("/multi-agent/new");
    // Expected: the repo travels as ?repo=, empty params are omitted.
    expect(configureRunHref("p1", "r 1")).toBe("/multi-agent/new?pr=p1&repo=r+1");
    expect(configureRunHref(null, "r1")).toBe("/multi-agent/new?repo=r1");
    expect(configureRunHref("", "")).toBe("/multi-agent/new");
  });
});
