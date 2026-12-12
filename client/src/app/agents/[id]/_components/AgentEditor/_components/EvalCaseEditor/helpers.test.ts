import { describe, it, expect } from "vitest";
import { diffLineKind } from "./helpers";

describe("diffLineKind", () => {
  it("classifies additions, deletions, hunks and file headers", () => {
    // Expected: each prefix maps to its kind, and "+++" / "---" are headers, not changes.
    expect(diffLineKind("+added")).toBe("add");
    expect(diffLineKind("-removed")).toBe("del");
    expect(diffLineKind("@@ -1 +1 @@")).toBe("hunk");
    expect(diffLineKind("+++ b/a.ts")).toBe("meta");
    expect(diffLineKind("--- a/a.ts")).toBe("meta");
  });

  it("treats context and empty lines as plain", () => {
    // Expected: a context line and an empty line have no highlight.
    expect(diffLineKind(" context")).toBe("plain");
    expect(diffLineKind("")).toBe("plain");
  });
});
