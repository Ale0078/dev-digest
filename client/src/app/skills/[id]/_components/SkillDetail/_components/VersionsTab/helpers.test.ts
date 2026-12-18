import { describe, it, expect } from "vitest";
import { hasChanges } from "./helpers";

describe("hasChanges", () => {
  it("is false when every line is unchanged", () => {
    // Expected: a diff of only "same" lines reports no changes.
    expect(hasChanges([{ kind: "same", text: "a" }])).toBe(false);
  });

  it("is true when any line was added or deleted", () => {
    // Expected: one added line is enough to report a change.
    expect(hasChanges([{ kind: "same", text: "a" }, { kind: "add", text: "b" }])).toBe(true);
  });
});
