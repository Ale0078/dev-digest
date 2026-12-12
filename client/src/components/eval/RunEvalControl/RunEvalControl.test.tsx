import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import eval_ from "../../../../messages/en/eval.json";
import { makeCase, makeRun } from "../fixtures";

const mocks = vi.hoisted(() => ({
  cases: { data: undefined as unknown },
  runs: { data: undefined as unknown },
  mutateAsync: vi.fn(),
}));

vi.mock("@/lib/hooks/eval", () => ({
  useAgentEvalCases: () => mocks.cases,
  useAgentEvalRuns: () => mocks.runs,
  useStartEvalRun: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}));

import { RunEvalControl } from "./RunEvalControl";

afterEach(() => {
  cleanup();
  mocks.mutateAsync.mockReset();
});

function setup(opts: { confirmed: number; runs?: ReturnType<typeof makeRun>[] }) {
  const cases = Array.from({ length: opts.confirmed }, (_, i) => makeCase({ id: `c${i}` }));
  mocks.cases.data = { dataset_version: 1, cases: cases.map((c) => ({ ...c, last_result: "never_run" })) };
  mocks.runs.data = { runs: opts.runs ?? [], trend: [] };
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: eval_ }}>
      <RunEvalControl agentId="agent-1" />
    </NextIntlClientProvider>,
  );
}

describe("RunEvalControl", () => {
  it("is disabled with a hint when the agent has no confirmed case", () => {
    setup({ confirmed: 0 });
    // Expected: the button is disabled and the hint says to add a case first.
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();
    expect(screen.getByText("Add or confirm a case first")).toBeInTheDocument();
  });

  it("asks for confirmation with the case count and the last run cost", () => {
    setup({ confirmed: 8, runs: [makeRun({ cost_usd: 0.1234 })] });
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    // Expected: the confirmation names 8 cases and the last cost.
    expect(screen.getByText(/8 cases/)).toHaveTextContent("Last eval run cost: $0.1234");
  });

  it("shows an em dash when the last run cost is unknown", () => {
    setup({ confirmed: 2, runs: [makeRun({ cost_usd: null })] });
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    // Expected: unknown cost is "—", not "$0".
    expect(screen.getByText(/2 cases/)).toHaveTextContent("Last eval run cost: —");
  });

  it("starts the run after the confirmation", async () => {
    mocks.mutateAsync.mockResolvedValue({ run_id: "r", status: "running" });
    setup({ confirmed: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    // Expected: confirming starts exactly one run and closes the dialog.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("shows the server message when the start is rejected", async () => {
    mocks.mutateAsync.mockRejectedValue(new Error("No API key for openai. Add it in Settings → API Keys."));
    setup({ confirmed: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    // Expected: the 4xx message is shown inside the dialog, which stays open.
    expect(await screen.findByRole("alert")).toHaveTextContent("Settings → API Keys");
  });

  it("is disabled and shows k/N cases while a run is in progress", () => {
    setup({ confirmed: 8, runs: [makeRun({ status: "running", progress: { done: 3, total: 8 } })] });
    // Expected: a running run blocks a second start.
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
    // Expected: progress is shown as "3/8 cases".
    expect(screen.getByText("3/8 cases")).toBeInTheDocument();
  });

  it("shows the progress of a run that was already running on a fresh mount", () => {
    setup({ confirmed: 4, runs: [makeRun({ status: "running", progress: { done: 1, total: 4 } })] });
    // Expected: progress comes from the server data on mount, so a reload shows "1/4 cases".
    expect(screen.getByText("1/4 cases")).toBeInTheDocument();
  });
});
