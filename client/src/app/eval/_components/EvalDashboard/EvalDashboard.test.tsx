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
  it("shows one card per agent with its name, model, version, passed cases and metrics", () => {
    const last = makeRun({ prompt_version: 5, metrics: { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, cases_passed: 3, cases_total: 4 } });
    setup({ data: { agents: [{ agent_id: "a1", agent_name: "Sec", model: "gpt-4.1", last_run: last }], recent_runs: [last] } });
    const card = screen.getByRole("link", { name: /Sec/ });
    // Expected: the card opens the agent's eval page.
    expect(card).toHaveAttribute("href", "/eval/agents/a1");
    // Expected: the card shows model, prompt version, passed/total and the three metrics.
    expect(card).toHaveTextContent("gpt-4.1");
    expect(card).toHaveTextContent("v5");
    expect(card).toHaveTextContent("3/4 cases passed");
    expect(card).toHaveTextContent("Recall: 80%");
    expect(card).toHaveTextContent("Precision: 90%");
    expect(card).toHaveTextContent("Grounding pass rate: 100%");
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
