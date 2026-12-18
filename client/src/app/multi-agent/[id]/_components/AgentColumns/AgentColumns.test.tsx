import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../messages/en/runs.json";
import { finding, lane } from "../fixtures";
import { AgentColumns } from "./AgentColumns";

afterEach(cleanup);

const lanes = [
  lane("r1", "Alpha", "done", [finding("1", { severity: "CRITICAL", title: "SQL injection", file: "src/db.ts", start_line: 4, end_line: 4 })]),
  lane("r2", "Beta", "done", []),
  lane("r3", "Gamma", "failed", [], { error: "boom" }),
];

const renderCols = (onViewTrace = vi.fn()) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <AgentColumns lanes={lanes} onViewTrace={onViewTrace} />
    </NextIntlClientProvider>,
  );

describe("AgentColumns", () => {
  it("AC-26 renders one column per lane with compact finding cards", () => {
    renderCols();
    // Expected: one section per lane; the card shows severity text, title and file:line.
    expect(document.querySelectorAll("section")).toHaveLength(3);
    expect(screen.getByText("SQL injection")).toBeInTheDocument();
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
    expect(screen.getByText("src/db.ts:4")).toBeInTheDocument();
  });

  it("AC-27 a done lane with no findings says so, and every column shows a findings count", () => {
    renderCols();
    // Expected: "No findings." once; counts "1 finding" and "0 findings".
    expect(screen.getAllByText("No findings.")).toHaveLength(1);
    expect(screen.getByText("1 finding")).toBeInTheDocument();
    expect(screen.getAllByText("0 findings")).toHaveLength(2);
  });

  it("AC-44 View trace reports the lane's run id", () => {
    const onViewTrace = vi.fn();
    renderCols(onViewTrace);
    fireEvent.click(screen.getAllByRole("button", { name: "View trace" })[1]!);
    // Expected: second lane's run id.
    expect(onViewTrace).toHaveBeenCalledWith("r2");
  });
});
