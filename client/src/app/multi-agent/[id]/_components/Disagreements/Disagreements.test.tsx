import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../messages/en/runs.json";
import { finding, lane } from "../fixtures";
import { Disagreements } from "./Disagreements";

afterEach(cleanup);

const renderD = (lanes: ReturnType<typeof lane>[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <Disagreements lanes={lanes} />
    </NextIntlClientProvider>,
  );

const conflicting = [
  lane("r1", "Alpha", "done", [finding("1", { severity: "CRITICAL", title: "Hot", file: "a.ts", start_line: 1, end_line: 1 })]),
  lane("r2", "Beta", "done", []),
  lane("r3", "Gamma", "failed"),
];

describe("Disagreements", () => {
  it("AC-34 renders a row per location with a text verdict for every agent", () => {
    renderD(conflicting);
    // Expected: flagged, did not flag, did not run texts.
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
    expect(screen.getAllByText("Hot")).toHaveLength(2);
    // Expected: the group heading shows file, line range and the title of the group's top finding.
    expect(screen.getByRole("heading", { name: "a.ts:1 Hot" })).toBeInTheDocument();
    expect(screen.getByText("did not flag")).toBeInTheDocument();
    expect(screen.getByText("did not run")).toBeInTheDocument();
  });

  it("AC-35 the conflicts toggle is a labelled group, off by default", () => {
    renderD(conflicting);
    const group = screen.getByRole("group", { name: "Show only conflicts" });
    // Expected: switch is off.
    expect(within(group).getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("AC-36 only-conflicts hides agreeing rows", () => {
    renderD([
      lane("r1", "Alpha", "done", [finding("1", { title: "Agreed", file: "a.ts", start_line: 1, end_line: 1 })]),
      lane("r2", "Beta", "done", [finding("2", { title: "Agreed", file: "a.ts", start_line: 1, end_line: 1 })]),
    ]);
    // Expected: the agreed row shows by default, disappears with the toggle and the empty text appears.
    expect(screen.getAllByText("WARNING")).toHaveLength(2);
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.queryByText("WARNING")).not.toBeInTheDocument();
    expect(screen.getByText(/No conflicts/)).toBeInTheDocument();
  });

  it("AC-34 the row title is the highest-severity finding's, and a multi-line range is shown", () => {
    renderD([
      lane("r1", "Alpha", "done", [finding("1", { severity: "SUGGESTION", title: "Minor", file: "b.ts", start_line: 5, end_line: 9 })]),
      lane("r2", "Beta", "done", [finding("2", { severity: "CRITICAL", title: "Major", file: "b.ts", start_line: 7, end_line: 8 })]),
    ]);
    // Expected: heading "b.ts:5-9" with the CRITICAL title "Major" (not "Minor"); each cell keeps its own title.
    expect(screen.getByRole("heading", { name: "b.ts:5-9 Major" })).toBeInTheDocument();
    expect(screen.getByText("Minor")).toBeInTheDocument();
  });

  it("AC-38 only-conflicts hides exactly the agreeing group among several", () => {
    renderD([
      lane("r1", "Alpha", "done", [
        finding("1", { title: "Agreed", file: "a.ts", start_line: 1, end_line: 1 }),
        finding("2", { severity: "CRITICAL", title: "OnlyAlpha1", file: "b.ts", start_line: 1, end_line: 1 }),
        finding("3", { severity: "CRITICAL", title: "OnlyAlpha2", file: "c.ts", start_line: 1, end_line: 1 }),
      ]),
      lane("r2", "Beta", "done", [finding("4", { title: "Agreed", file: "a.ts", start_line: 1, end_line: 1 })]),
    ]);
    fireEvent.click(screen.getByRole("switch"));
    // Expected: the two conflict rows stay, the agreeing row is gone.
    expect(screen.getByText("b.ts:1")).toBeInTheDocument();
    expect(screen.getByText("c.ts:1")).toBeInTheDocument();
    expect(screen.queryByText("a.ts:1")).not.toBeInTheDocument();
  });

  it("AC-37 a running lane shows its cell as running", () => {
    renderD([lane("r1", "Alpha", "done", [finding("1")]), lane("r2", "Beta", "running")]);
    // Expected: "running" cell text.
    expect(screen.getByText("running")).toBeInTheDocument();
  });
});
