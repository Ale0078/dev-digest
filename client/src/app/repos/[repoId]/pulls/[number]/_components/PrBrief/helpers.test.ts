import { describe, it, expect } from "vitest";
import type { BriefInput, ReviewRecord } from "@devdigest/shared";
import { FEATURE_MODELS } from "@/lib/feature-models";
import {
  briefModelName,
  formatBriefCost,
  formatBriefDuration,
  formatBriefTokens,
  inputLabel,
  missingInputs,
  newestCompletedReview,
  parseRiskRef,
} from "./helpers";

describe("parseRiskRef", () => {
  it("takes the start line of a range", () => {
    expect(parseRiskRef("src/a.ts:12-18")).toEqual({ path: "src/a.ts", line: 12 });
  });
  it("reads path:line", () => {
    expect(parseRiskRef("src/a.ts:40")).toEqual({ path: "src/a.ts", line: 40 });
  });
  it("has no line for a bare path", () => {
    expect(parseRiskRef("pkg.json")).toEqual({ path: "pkg.json", line: null });
  });
  it("drops a line below 1", () => {
    expect(parseRiskRef("src/a.ts:0")).toEqual({ path: "src/a.ts", line: null });
  });
});

describe("briefModelName", () => {
  it("prefers the model configured in Settings", () => {
    expect(briefModelName({ feature_models: { risk_brief: { model: "gpt-x" } } }, FEATURE_MODELS)).toBe("gpt-x");
  });
  it("falls back to the registry default", () => {
    expect(briefModelName({ feature_models: {} }, FEATURE_MODELS)).toBe("gpt-4.1");
    expect(briefModelName(undefined, FEATURE_MODELS)).toBe("gpt-4.1");
  });
  it("is null when the registry has no entry", () => {
    expect(briefModelName(undefined, [])).toBeNull();
  });
});

describe("brief formatters", () => {
  it("prints tokens as 8.2K→1.3K", () => {
    expect(formatBriefTokens(8200, 1300)).toBe("8.2K→1.3K");
  });
  it("prints cost as $0.014, and — when unknown", () => {
    expect(formatBriefCost(0.014)).toBe("$0.014");
    expect(formatBriefCost(null)).toBe("—");
    expect(formatBriefCost(undefined)).toBe("—");
  });
  it("keeps tiny and large costs readable", () => {
    expect(formatBriefCost(0.0002)).toBe("<$0.001");
    expect(formatBriefCost(0)).toBe("$0.000");
    expect(formatBriefCost(2.5)).toBe("$2.50");
  });
  it("prints the generation time", () => {
    expect(formatBriefDuration(850)).toBe("850ms");
    expect(formatBriefDuration(3200)).toBe("3.2s");
  });
});

const input = (kind: BriefInput["kind"], status: BriefInput["status"], ref = ""): BriefInput => ({
  kind,
  ref,
  status,
  reason: null,
  tokens: 0,
});

describe("missingInputs / inputLabel", () => {
  it("keeps only the missing entries", () => {
    const list = [input("pr_title", "used"), input("intent", "missing"), input("blast_radius", "degraded")];
    expect(missingInputs(list).map((i) => i.kind)).toEqual(["intent"]);
  });
  it("adds the reference for kinds that can repeat", () => {
    expect(inputLabel(input("linked_issue", "missing", "#7"), "Linked issue")).toBe("Linked issue #7");
    expect(inputLabel(input("intent", "missing", "intent"), "Intent")).toBe("Intent");
  });
});

describe("newestCompletedReview", () => {
  const r = (id: string, kind: ReviewRecord["kind"], verdict: ReviewRecord["verdict"], created_at: string) =>
    ({ id, kind, verdict, created_at, findings: [] }) as unknown as ReviewRecord;
  it("picks the newest review of kind review with a verdict", () => {
    const list = [
      r("old", "review", "approve", "2026-11-01T00:00:00Z"),
      r("new", "review", "request_changes", "2026-11-03T00:00:00Z"),
      r("sum", "summary", "comment", "2026-11-05T00:00:00Z"),
      r("nov", "review", null, "2026-11-06T00:00:00Z"),
    ];
    expect(newestCompletedReview(list)?.id).toBe("new");
  });
  it("is null with no completed review", () => {
    expect(newestCompletedReview([])).toBeNull();
    expect(newestCompletedReview(undefined)).toBeNull();
  });
});
