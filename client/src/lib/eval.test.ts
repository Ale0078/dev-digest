import { describe, it, expect } from "vitest";
import {
  ExpectationsSchema,
  deltaPt,
  expectationKinds,
  formatPct,
  latestDone,
  metricDrops,
  parseExpectationsText,
  previousDone,
  progressLabel,
} from "./eval";
import { EvalExpectations } from "@devdigest/shared";
import { makeCase, makeRun } from "@/components/eval/fixtures";

describe("formatPct", () => {
  it("shows an em dash for an undefined ratio", () => {
    // Expected: a zero denominator (null) is shown as "—", never "0%".
    expect(formatPct(null)).toBe("—");
  });

  it("rounds a ratio to whole percent", () => {
    // Expected: 0.826 is shown as "83%".
    expect(formatPct(0.826)).toBe("83%");
  });
});

describe("deltaPt", () => {
  it("signs an improvement with a plus", () => {
    // Expected: 0.82 vs 0.78 is "+4pt".
    expect(deltaPt(0.82, 0.78)).toBe("+4pt");
  });

  it("signs a drop with a minus sign", () => {
    // Expected: 0.78 vs 0.80 is "−2pt" (U+2212).
    expect(deltaPt(0.78, 0.8)).toBe("−2pt");
  });

  it("shows 0pt for no change and null when a side is unknown", () => {
    // Expected: equal ratios give "0pt".
    expect(deltaPt(0.5, 0.5)).toBe("0pt");
    // Expected: an unknown side gives no delta.
    expect(deltaPt(null, 0.5)).toBeNull();
  });
});

describe("latestDone / previousDone", () => {
  const runs = [
    makeRun({ id: "r4", status: "running" }),
    makeRun({ id: "r3", status: "done" }),
    makeRun({ id: "r2", status: "failed" }),
    makeRun({ id: "r1", status: "done" }),
  ];

  it("returns the newest done run", () => {
    // Expected: a running run is skipped; r3 is the latest done run.
    expect(latestDone(runs)?.id).toBe("r3");
  });

  it("returns the done run right before the given run", () => {
    // Expected: after r3 the failed r2 is skipped and r1 is the previous done run.
    expect(previousDone(runs, { id: "r3" })?.id).toBe("r1");
  });

  it("returns null for the oldest run", () => {
    // Expected: there is nothing before r1.
    expect(previousDone(runs, { id: "r1" })).toBeNull();
  });
});

describe("metricDrops", () => {
  it("lists each lower metric with its drop in points", () => {
    const prev = makeRun({ metrics: { recall: 0.8, precision: 0.93, grounding_pass_rate: 1 } });
    const latest = makeRun({ metrics: { recall: 0.85, precision: 0.91, grounding_pass_rate: 0.9 } });
    // Expected: precision dropped 2pt and grounding 10pt; recall rose so it is absent.
    expect(metricDrops(latest, prev)).toEqual([
      { metric: "precision", pts: 2 },
      { metric: "grounding_pass_rate", pts: 10 },
    ]);
  });

  it("ignores undefined metrics and a missing previous run", () => {
    // Expected: no previous run means no drops.
    expect(metricDrops(makeRun(), null)).toEqual([]);
    // Expected: a null metric on either side is not compared.
    expect(metricDrops(makeRun({ metrics: { recall: null } }), makeRun())).toEqual([]);
  });
});

describe("progressLabel / expectationKinds", () => {
  it("returns done and total of a running run", () => {
    // Expected: progress 3 of 8 gives {3, 8}.
    expect(progressLabel(makeRun({ progress: { done: 3, total: 8 } }))).toEqual({ done: 3, total: 8 });
  });

  it("lists each kind once", () => {
    const c = makeCase({
      expectations: [
        { kind: "must_find", file: "a", start_line: 1, end_line: 1 },
        { kind: "must_find", file: "b", start_line: 1, end_line: 1 },
        { kind: "must_not_flag", file: "c", start_line: 1, end_line: 1 },
      ],
    });
    // Expected: two distinct kinds in first-seen order.
    expect(expectationKinds(c)).toEqual(["must_find", "must_not_flag"]);
  });
});

describe("parseExpectationsText", () => {
  it("accepts a valid expectation list", () => {
    const text = JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 3 }]);
    // Expected: valid JSON that matches the schema is ok.
    expect(parseExpectationsText(text).ok).toBe(true);
  });

  it("reports malformed JSON as a json error", () => {
    const r = parseExpectationsText("[{");
    // Expected: a syntax error is kind "json".
    expect(r.ok === false && r.kind).toBe("json");
  });

  it("reports a schema failure with the failing path", () => {
    const r = parseExpectationsText(JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 5, end_line: 2 }]));
    // Expected: start_line > end_line fails the schema at path 0.end_line.
    expect(r).toMatchObject({ ok: false, kind: "schema", path: "0.end_line" });
  });

  it("rejects an empty list and an unknown kind", () => {
    // Expected: an empty list breaks the min(1) rule.
    expect(parseExpectationsText("[]")).toMatchObject({ ok: false, kind: "schema" });
    // Expected: an unknown kind breaks the enum.
    expect(
      parseExpectationsText(JSON.stringify([{ kind: "nope", file: "a", start_line: 1, end_line: 1 }])),
    ).toMatchObject({ ok: false, kind: "schema", path: "0.kind" });
  });
});

describe("ExpectationsSchema", () => {
  const samples: unknown[] = [
    [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 3 }],
    [{ kind: "must_not_flag", file: "a.ts", start_line: 2, end_line: 2, severity: "WARNING", category: "bug", title: "t" }],
    [],
    [{ kind: "nope", file: "a.ts", start_line: 1, end_line: 1 }],
    [{ kind: "must_find", file: "", start_line: 1, end_line: 1 }],
    [{ kind: "must_find", file: "a.ts", start_line: 0, end_line: 1 }],
    [{ kind: "must_find", file: "a.ts", start_line: 5, end_line: 2 }],
    [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 1, severity: "HIGH" }],
    "text",
  ];

  it.each(samples.map((x, i) => [i, x] as const))("sample %i gets the same verdict as the shared contract", (_i, x) => {
    // Expected: the client-local schema accepts exactly what the shared contract accepts.
    expect(ExpectationsSchema.safeParse(x).success).toBe(EvalExpectations.safeParse(x).success);
  });
});
