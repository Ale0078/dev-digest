import { describe, it, expect } from "vitest";
import type { SpecFile } from "./types";
import {
  buildSelection,
  checkedPaths,
  droppedByBudget,
  estimateTokens,
  filterByPath,
  folderOf,
  groupByFolder,
  moveBy,
  moveRow,
  reconcileSelection,
  removeRow,
  serializePreview,
  toggleRow,
} from "./project-context";

const f = (path: string, tokens: number | null = 10): SpecFile => ({ path, tokens, readable: tokens != null });

describe("project-context helpers", () => {
  it("groups by folder in path order and splits folder/name", () => {
    const g = groupByFolder([f("specs/b.md"), f("README.md"), f("docs/x.md"), f("specs/a.md")]);
    expect(g.map((x) => x.folder)).toEqual(["", "docs", "specs"]);
    expect(g[2]?.files.map((x) => x.path)).toEqual(["specs/a.md", "specs/b.md"]);
    expect(folderOf("a/b/c.md")).toBe("a/b");
  });

  it("filters by path ignoring case", () => {
    const items = [f("Specs/Auth.md"), f("docs/x.md")];
    expect(filterByPath(items, " AUTH ").map((i) => i.path)).toEqual(["Specs/Auth.md"]);
    expect(filterByPath(items, "")).toHaveLength(2);
  });

  it("lists attached first in saved order (incl. missing), then the rest by path", () => {
    const rows = buildSelection([f("a.md"), f("b.md"), f("c.md")], ["c.md", "gone.md", "a.md"]);
    expect(rows.map((r) => [r.path, r.checked])).toEqual([
      ["c.md", true],
      ["gone.md", true],
      ["a.md", true],
      ["b.md", false],
    ]);
    // order b, a, c as saved
    expect(checkedPaths(buildSelection([f("a.md"), f("b.md"), f("c.md")], ["b.md", "a.md", "c.md"]))).toEqual([
      "b.md",
      "a.md",
      "c.md",
    ]);
  });

  it("keeps edits on reconcile, drops vanished unchecked rows, appends new files", () => {
    const rows = [
      { path: "a.md", checked: true },
      { path: "old.md", checked: false },
      { path: "gone.md", checked: true },
    ];
    expect(reconcileSelection(rows, [f("a.md"), f("new.md")]).map((r) => r.path)).toEqual(["a.md", "gone.md", "new.md"]);
  });

  it("moves rows by drag and by one step", () => {
    const rows = buildSelection([f("a.md"), f("b.md"), f("c.md")], []);
    expect(moveRow(rows, "c.md", "a.md").map((r) => r.path)).toEqual(["c.md", "a.md", "b.md"]);
    expect(moveBy(rows, "a.md", 1).map((r) => r.path)).toEqual(["b.md", "a.md", "c.md"]);
    expect(moveBy(rows, "a.md", -1)).toBe(rows);
    expect(moveBy(rows, "c.md", 1)).toBe(rows);
    expect(toggleRow(rows, "b.md")[1]?.checked).toBe(true);
    expect(removeRow(rows, "b.md")).toHaveLength(2);
  });

  it("estimates tokens once per path, inherited duplicates included", () => {
    const files = [f("a.md", 120), f("b.md", 197), f("c.md", 5)];
    expect(estimateTokens(["a.md", "b.md", "a.md"], files)).toBe(317);
    expect(estimateTokens(["a.md", "missing.md"], files)).toBe(120);
  });

  it("drops the document that pushes the sum over 24,000, and every later one", () => {
    const files = [f("1.md", 8000), f("2.md", 8000), f("3.md", 8000), f("4.md", 8000), f("5.md", 1)];
    expect(droppedByBudget(["1.md", "2.md", "3.md", "4.md", "5.md"], files)).toEqual(["4.md", "5.md"]);
    expect(droppedByBudget(["1.md", "2.md", "3.md"], files)).toEqual([]);
    // a 9,500-token document counts as 8,000 (it is truncated)
    expect(droppedByBudget(["x.md", "y.md", "z.md"], [f("x.md", 9500), f("y.md", 9500), f("z.md", 9500)])).toEqual([]);
  });

  it("serializes the skill preview", () => {
    expect(serializePreview(["a.md", "b/c.md"])).toBe("## Project context\n- a.md\n- b/c.md");
  });
});
