import { describe, it, expect } from "vitest";
import { countBlockers } from "./helpers";

type F = Parameters<typeof countBlockers>[0][number];
const f = (severity: F["severity"], dismissed_at: string | null = null): F => ({ severity, dismissed_at });

describe("countBlockers", () => {
  it("counts only CRITICAL findings", () => {
    expect(countBlockers([f("CRITICAL"), f("WARNING"), f("SUGGESTION"), f("CRITICAL")])).toBe(2);
  });

  it("does not count dismissed CRITICAL findings", () => {
    expect(countBlockers([f("CRITICAL", "2026-11-01T00:00:00Z"), f("CRITICAL")])).toBe(1);
  });

  it("is 0 for no findings", () => {
    expect(countBlockers([])).toBe(0);
  });
});
