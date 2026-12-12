import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import evalMessages from "../../../../../../../messages/en/eval.json";
import agentsMessages from "../../../../../../../messages/en/agents.json";
import { makeRun } from "@/components/eval/fixtures";

const mocks = vi.hoisted(() => ({ runs: {} as Record<string, unknown> }));

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/eval/RunEvalControl", () => ({ RunEvalControl: () => null }));
vi.mock("@/lib/hooks/eval", () => ({
  useAgentEvalRuns: () => mocks.runs,
  useEvalRun: () => ({ data: undefined, isLoading: true }),
}));

vi.mock("@/lib/hooks/agents", () => ({ useAgent: () => ({ data: { id: "agent-1", name: "Security reviewer" } }) }));

import { AgentEvalView } from "./AgentEvalView";

afterEach(cleanup);

function setup(runs: ReturnType<typeof makeRun>[]) {
  mocks.runs = { data: { runs, trend: [] } };
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages, agents: agentsMessages }}>
      <AgentEvalView agentId="agent-1" runId={null} onRun={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

const run = (id: string, day: number, over: Parameters<typeof makeRun>[0] = {}) =>
  makeRun({ id, started_at: `2026-12-0${day}T10:00:00.000Z`, ...over });

describe("AgentEvalView", () => {
  it("shows the change from the previous done run as signed text", () => {
    setup([
      run("r2", 2, { metrics: { recall: 0.82 } }),
      run("r1", 1, { metrics: { recall: 0.78 } }),
    ]);
    // Expected: recall rose 4 points, shown as "+4pt" with the full phrase as its title.
    const delta = screen.getByTitle("+4pt vs previous run");
    expect(delta).toHaveTextContent("+4pt");
  });

  it("shows a banner naming each metric that dropped and by how much", () => {
    setup([
      run("r2", 2, { metrics: { precision: 0.91 } }),
      run("r1", 1, { metrics: { precision: 0.93 } }),
    ]);
    // Expected: precision dipped 2 points on v2 and the banner says so.
    expect(screen.getByRole("alert")).toHaveTextContent("Precision dipped 2pt");
    expect(screen.getByRole("alert")).toHaveTextContent("on v2");
  });

  it("shows no banner when nothing dropped", () => {
    setup([run("r2", 2), run("r1", 1)]);
    // Expected: equal metrics raise no alert.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an em dash for an undefined metric and an unknown cost", () => {
    setup([run("r1", 1, { cost_usd: null, metrics: { precision: null } })]);
    const row = screen.getAllByRole("row")[1] as HTMLElement;
    // Expected: precision and cost are "—" in the history row.
    expect(within(row).getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("shows k/N scored next to the metrics of a partial run", () => {
    setup([run("r1", 1, { status: "partial", metrics: { cases_scored: 3, cases_total: 5 } })]);
    // Expected: a partial run states how many cases were scored.
    expect(screen.getByText("3/5 scored")).toBeInTheDocument();
  });

  it("lists runs newest first with model, prompt and dataset version", () => {
    setup([run("r1", 1, { model: "old-model" }), run("r2", 2, { model: "new-model" })]);
    const rows = screen.getAllByRole("row");
    // Expected: the newest run is the first data row, with model and dataset in its meta line.
    expect(rows[1]).toHaveTextContent("new-model");
    expect(rows[2]).toHaveTextContent("old-model");
    expect(rows[1]).toHaveTextContent("v2");
    expect(rows[1]).toHaveTextContent("dataset v3");
  });

  it("enables Compare only with exactly two runs selected", () => {
    setup([run("r3", 3), run("r2", 2), run("r1", 1)]);
    const boxes = screen.getAllByRole("checkbox");
    const compare = screen.getByRole("button", { name: "Compare" });
    // Expected: disabled with none and with one selected.
    expect(compare).toBeDisabled();
    fireEvent.click(boxes[0]!);
    expect(compare).toBeDisabled();
    // Expected: enabled with two.
    fireEvent.click(boxes[1]!);
    expect(compare).toBeEnabled();
    // Expected: disabled again with three.
    fireEvent.click(boxes[2]!);
    expect(compare).toBeDisabled();
  });

  it("shows recall, precision, grounding and passed out of total in the run history row", () => {
    setup([run("r1", 1, { metrics: { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, cases_passed: 3, cases_total: 4 } })]);
    const row = screen.getAllByRole("row")[1] as HTMLElement;
    // Expected: the row carries the three ratios and passed/total as visible text.
    expect(row).toHaveTextContent("80%");
    expect(row).toHaveTextContent("90%");
    expect(row).toHaveTextContent("100%");
    expect(row).toHaveTextContent("3/4");
  });

  it("shows how many runs are selected", () => {
    setup([run("r3", 3), run("r2", 2)]);
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    // Expected: the header says "2 selected".
    expect(screen.getByText("2 selected")).toBeInTheDocument();
  });

  it("opens a run from its version button", () => {
    const onRun = vi.fn();
    mocks.runs = { data: { runs: [run("r2", 2)], trend: [] } };
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: evalMessages, agents: agentsMessages }}>
        <AgentEvalView agentId="agent-1" runId={null} onRun={onRun} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open run v2" }));
    // Expected: the run id goes to onRun.
    expect(onRun).toHaveBeenCalledWith("r2");
  });

  it("takes the agent name from the agent, not from the runs", () => {
    setup([]);
    // Expected: the title names the agent although it has no runs.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Security reviewer");
  });
});
