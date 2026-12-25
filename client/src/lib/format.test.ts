import { describe, it, expect } from "vitest";
import { formatDuration } from "./format";

describe("formatDuration", () => {
  it("renders milliseconds as seconds with one decimal", () => {
    // Expected: 8200 ms is shown as "8.2s".
    expect(formatDuration(8200)).toBe("8.2s");
  });

  it("shows an em dash for an unknown duration", () => {
    // Expected: null and undefined are "—", never "0.0s".
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
  });
});
