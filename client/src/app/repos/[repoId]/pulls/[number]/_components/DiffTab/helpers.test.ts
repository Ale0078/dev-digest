import { describe, it, expect } from "vitest";
import type { PrFile, SmartDiffResponse } from "@devdigest/shared";
import { buildViewGroups, diffFocusQuery, parseDiffFocus, resolveFocus } from "./helpers";

const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null }) as PrFile;
const sf = (path: string) => ({ path, additions: 1, deletions: 0, finding_lines: [] as number[] });

const SMART: SmartDiffResponse = {
  groups: [
    { role: "core", files: [sf("src/a.ts"), sf("src/b.ts")] },
    { role: "tests", files: [] },
    { role: "wiring", files: [] },
    { role: "docs", files: [sf("README.md")] },
    { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
};
// GitHub order differs from group order
const FILES = [file("pnpm-lock.yaml"), file("src/b.ts"), file("README.md"), file("src/a.ts")];
const t = (k: string) => k;

describe("buildViewGroups", () => {
  it("drops empty groups and keeps GitHub order inside a group", () => {
    const g = buildViewGroups(SMART, FILES, new Set(), true, t);
    expect(g.map((x) => x.key)).toEqual(["core", "docs", "boilerplate"]);
    expect(g[0]!.files.map((f) => f.path)).toEqual(["src/b.ts", "src/a.ts"]);
  });

  it("collapses docs and boilerplate by default", () => {
    const g = buildViewGroups(SMART, FILES, new Set(), true, t);
    expect(g.map((x) => [x.key, x.defaultOpen])).toEqual([
      ["core", true],
      ["docs", false],
      ["boilerplate", false],
    ]);
  });

  it("counts files with findings per group", () => {
    const g = buildViewGroups(SMART, FILES, new Set(["src/a.ts", "README.md"]), true, t);
    expect(g.map((x) => x.findingFileCount)).toEqual([1, 1, 0]);
  });

  it("uses null counts when no review has run (or it is unknown)", () => {
    expect(buildViewGroups(SMART, FILES, new Set(["src/a.ts"]), false, t).every((x) => x.findingFileCount === null)).toBe(true);
    expect(buildViewGroups(SMART, FILES, new Set(), undefined, t).every((x) => x.findingFileCount === null)).toBe(true);
  });
});

describe("buildViewGroups focus", () => {
  it("opens a normally collapsed group that holds the focused file", () => {
    const g = buildViewGroups(SMART, FILES, new Set(), true, t, "pnpm-lock.yaml");
    expect(g.map((x) => [x.key, x.defaultOpen])).toEqual([
      ["core", true],
      ["docs", false],
      ["boilerplate", true],
    ]);
  });
});

describe("diffFocusQuery", () => {
  it("sets tab, file and line, encoding the path", () => {
    expect(diffFocusQuery("tab=overview", "src/config.ts", 12)).toBe("tab=diff&file=src%2Fconfig.ts&line=12");
  });
  it("keeps unrelated params and replaces an old target", () => {
    expect(diffFocusQuery("trace=r1&tab=overview&file=a.ts&line=3", "b.ts", null)).toBe("trace=r1&tab=diff&file=b.ts");
  });
});

describe("parseDiffFocus", () => {
  const sp = (q: string) => new URLSearchParams(q);
  it("reads file and an integer line", () => {
    expect(parseDiffFocus(sp("tab=diff&file=src%2Fa.ts&line=12"))).toEqual({ file: "src/a.ts", line: 12 });
  });
  it("rejects a non-numeric, zero or negative line (the file is kept)", () => {
    expect(parseDiffFocus(sp("file=a.ts&line=abc"))).toEqual({ file: "a.ts", line: null });
    expect(parseDiffFocus(sp("file=a.ts&line=0"))).toEqual({ file: "a.ts", line: null });
    expect(parseDiffFocus(sp("file=a.ts&line=-3"))).toEqual({ file: "a.ts", line: null });
    expect(parseDiffFocus(sp("file=a.ts&line=1.5"))).toEqual({ file: "a.ts", line: null });
  });
  it("is null without a file", () => {
    expect(parseDiffFocus(sp("tab=diff&line=3"))).toBeNull();
  });
});

describe("resolveFocus", () => {
  const withPatch = (path: string): PrFile =>
    ({ path, additions: 1, deletions: 0, patch: "@@ -10,2 +10,3 @@\n a\n+b\n c" }) as PrFile;
  const files = [withPatch("src/a.ts"), file("src/binary.png")];
  it("is ok for a PR file and a new-side line of its diff", () => {
    expect(resolveFocus(files, { file: "src/a.ts", line: 11 })).toBe("ok");
    expect(resolveFocus(files, { file: "src/a.ts", line: null })).toBe("ok");
  });
  it("is file-missing for a path outside the PR or a file without a patch", () => {
    expect(resolveFocus(files, { file: "src/other.ts", line: 1 })).toBe("file-missing");
    expect(resolveFocus(files, { file: "src/binary.png", line: 1 })).toBe("file-missing");
  });
  it("is line-missing when no new-side line matches", () => {
    expect(resolveFocus(files, { file: "src/a.ts", line: 999 })).toBe("line-missing");
    expect(resolveFocus(files, { file: "src/a.ts", line: 1 })).toBe("line-missing");
  });
});
