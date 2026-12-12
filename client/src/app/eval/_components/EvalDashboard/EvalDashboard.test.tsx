import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import evalMessages from "../../../../../messages/en/eval.json";
import agentsMessages from "../../../../../messages/en/agents.json";
import { makeRun } from "@/components/eval/fixtures";

const mocks = vi.hoisted(() => ({
  q: {} as Record<string, unknown>,
}));

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalDashboard: () => mocks.q }));

import { EvalDashboard } from "./EvalDashboard";

afterEach(cleanup);

function setup(q: Record<string, unknown>) {
  mocks.q = q;
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages, agents: agentsMessages }}>
      <EvalDashboard />
    </NextIntlClientProvider>,
  );
}

describe("EvalDashboard", () => {
  it("shows one row per agent with its name, model, last run line and the three metrics", () => {
    const last = makeRun({ prompt_version: 5, metrics: { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, cases_passed: 3, cases_total: 4 } });
    setup({ data: { agents: [{ agent_id: "a1", agent_name: "Sec", model: "gpt-4.1", last_run: last }], recent_runs: [last] } });
    const card = screen.getByRole("link", { name: /Sec/ });
    // Expected: the row opens the agent's eval page.
    expect(card).toHaveAttribute("href", "/eval/agents/a1");
    // Expected: the row shows model, "Last run v5", passed/total and the three percentages.
    expect(card).toHaveTextContent("gpt-4.1");
    expect(card).toHaveTextContent("Last run v5");
    expect(card).toHaveTextContent("3/4 pass");
    expect(card).toHaveTextContent("80%");
    expect(card).toHaveTextContent("90%");
    expect(card).toHaveTextContent("100%");
  });

  it("draws the recall sparkline only with two done runs of the agent in recent runs", () => {
    const newer = makeRun({ id: "n", started_at: "2026-12-02T10:00:00.000Z" });
    const older = makeRun({ id: "o", started_at: "2026-12-01T10:00:00.000Z" });
    setup({ data: { agents: [{ agent_id: "agent-1", agent_name: "Sec", model: "m", last_run: newer }], recent_runs: [newer, older] } });
    // Expected: two points draw an svg inside the row.
    expect(screen.getByRole("link", { name: /Sec/ }).querySelector("svg circle")).not.toBeNull();
    cleanup();
    setup({ data: { agents: [{ agent_id: "agent-1", agent_name: "Sec", model: "m", last_run: newer }], recent_runs: [newer] } });
    // Expected: one point draws no sparkline path.
    expect(screen.getByRole("link", { name: /Sec/ }).querySelector("svg circle")).toBeNull();
  });

  it("shows k/N cases on the card of a running agent", () => {
    const last = makeRun({ status: "running", progress: { done: 3, total: 8 } });
    setup({ data: { agents: [{ agent_id: "a1", agent_name: "Sec", model: "m", last_run: last }], recent_runs: [last] } });
    // Expected: progress is shown as "3/8 cases".
    expect(screen.getByText("3/8 cases")).toBeInTheDocument();
  });

  it("limits the recent runs table to 20 rows", () => {
    const runs = Array.from({ length: 25 }, (_, i) => makeRun({ id: `r${i}` }));
    setup({ data: { agents: [{ agent_id: "a1", agent_name: "Sec", model: "m", last_run: runs[0] }], recent_runs: runs } });
    // Expected: header row + 20 data rows.
    expect(screen.getAllByRole("row")).toHaveLength(21);
  });

  it("shows the status word and passed/total in a recent run row", () => {
    const run = makeRun({ status: "partial", metrics: { cases_passed: 2, cases_total: 5 } });
    setup({ data: { agents: [{ agent_id: "a1", agent_name: "Sec", model: "m", last_run: run }], recent_runs: [run] } });
    const row = screen.getAllByRole("row")[1]!;
    // Expected: the row carries the status word, three percentages and passed/total.
    expect(row).toHaveTextContent("partial");
    expect(row).toHaveTextContent("80%");
    expect(row).toHaveTextContent("2/5");
  });

  it("shows an empty state with a link to Agents when there are no runs", () => {
    setup({ data: { agents: [], recent_runs: [] } });
    // Expected: the empty state and a link to /agents.
    expect(screen.getByText("No eval runs yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Agents" })).toHaveAttribute("href", "/agents");
  });

  it("shows the error message with a Retry button when loading fails", () => {
    const refetch = vi.fn();
    setup({ isError: true, error: new Error("boom"), refetch });
    // Expected: the message is shown and Retry reloads.
    expect(screen.getByText("boom")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(refetch).toHaveBeenCalled();
  });
});
