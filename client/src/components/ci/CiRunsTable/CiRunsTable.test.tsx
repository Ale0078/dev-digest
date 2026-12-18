import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { CiRunsTable, type CiRunsTableProps } from "./CiRunsTable";
import { makeRun, renderWithIntl } from "@/test/ci-fixtures";

afterEach(cleanup);

const base: CiRunsTableProps = {
  runs: [],
  showAgent: true,
  pageSize: 50,
  page: 1,
  hasNext: false,
  onPage: () => {},
};

describe("CiRunsTable", () => {
  it("renders 50 of 51 runs in the given order with all ten values, links and a next-page control (AC-76)", () => {
    const runs = Array.from({ length: 51 }, (_, i) =>
      makeRun({ id: `r${i}`, github_run_id: 1000 - i, pr_number: 100 - i, ran_at: new Date(Date.UTC(2026, 11, 18, 12, 0, 51 - i)).toISOString() }),
    );
    const onPage = vi.fn();
    renderWithIntl(<CiRunsTable {...base} runs={runs} hasNext onPage={onPage} />);
    const rows = screen.getAllByRole("row").slice(1);
    // Expected: the 51st run is cut by the page size, the rest keep the API's newest-first order.
    expect(rows).toHaveLength(50);
    expect(within(rows[0]!).getByRole("link", { name: "#100" })).toBeInTheDocument();
    expect(within(rows[49]!).getByRole("link", { name: "#51" })).toBeInTheDocument();
    // Expected: ten columns, including the agent column.
    expect(screen.getAllByRole("columnheader")).toHaveLength(10);
    const first = within(rows[0]!);
    // Expected: the PR and Actions links point to the API's GitHub URLs.
    expect(first.getByRole("link", { name: "#100" })).toHaveAttribute("href", "https://github.com/acme/payments-api/pull/5");
    expect(first.getByRole("link", { name: "View" })).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/actions/runs/101",
    );
    // Expected: repository, agent, verdict, findings, cost, duration and status all render.
    expect(first.getByText("acme/payments-api")).toBeInTheDocument();
    expect(first.getByText("Security Reviewer")).toBeInTheDocument();
    expect(first.getByText("Changes requested")).toBeInTheDocument();
    expect(first.getByText("3")).toBeInTheDocument();
    expect(first.getByText("$0.0142")).toBeInTheDocument();
    expect(first.getByText("Succeeded")).toBeInTheDocument();
    // Expected: Next calls onPage with the following page.
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it("hides the agent column when showAgent is false (AC-80: nine columns)", () => {
    renderWithIntl(<CiRunsTable {...base} showAgent={false} pageSize={20} runs={[makeRun()]} />);
    // Expected: nine columns and no agent header.
    expect(screen.getAllByRole("columnheader")).toHaveLength(9);
    expect(screen.queryByRole("columnheader", { name: "Agent" })).toBeNull();
  });

  it("shows an em dash for unknown cost and duration (AC-77)", () => {
    renderWithIntl(<CiRunsTable {...base} runs={[makeRun({ cost_usd: null, duration_ms: null })]} />);
    const row = screen.getAllByRole("row")[1]!;
    // Expected: both cells read "—".
    expect(within(row).getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("shows 'Deleted agent' for a run without an agent (AC-78)", () => {
    renderWithIntl(<CiRunsTable {...base} runs={[makeRun({ agent_id: null, agent_name: null })]} />);
    // Expected: the agent cell reads "Deleted agent".
    expect(screen.getByText("Deleted agent")).toBeInTheDocument();
  });

  it("shows a skeleton while loading (AC-81)", () => {
    renderWithIntl(<CiRunsTable {...base} loading />);
    // Expected: a labelled loading region and no table.
    expect(screen.getByRole("status", { name: "Loading CI runs" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows the error with Retry that re-sends the request (AC-82)", () => {
    const onRetry = vi.fn();
    renderWithIntl(<CiRunsTable {...base} error={new Error("500 Internal Server Error")} onRetry={onRetry} />);
    // Expected: the error text is shown and Retry calls onRetry.
    expect(screen.getByText("500 Internal Server Error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("labels every status and verdict with text, not colour alone (NFR-7)", () => {
    const runs = [
      makeRun({ id: "a", status: "running", findings_count: null, verdict: null }),
      makeRun({ id: "b", status: "failed", findings_count: null, verdict: null, error: "result unavailable" }),
      makeRun({ id: "c", findings_count: 0, verdict: "comment" }),
    ];
    renderWithIntl(<CiRunsTable {...base} runs={runs} />);
    // Expected: each state has a text badge; a failed run shows its reason.
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("result unavailable")).toBeInTheDocument();
    expect(screen.getByText("No findings")).toBeInTheDocument();
    expect(screen.getByText("Commented")).toBeInTheDocument();
  });

  it("renders the empty slot instead of the table when there are no runs", () => {
    renderWithIntl(<CiRunsTable {...base} empty={<div>nothing here</div>} />);
    // Expected: the empty node replaces the table.
    expect(screen.getByText("nothing here")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("does not link a non-http URL", () => {
    renderWithIntl(<CiRunsTable {...base} runs={[makeRun({ pr_url: "javascript:alert(1)" })]} />);
    // Expected: the PR number is plain text, not a link.
    expect(screen.queryByRole("link", { name: "#5" })).toBeNull();
    expect(screen.getByText("#5")).toBeInTheDocument();
  });
});
