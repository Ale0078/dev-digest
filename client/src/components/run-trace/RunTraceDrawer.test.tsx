import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

// Mock the trace hooks so the drawer renders without a query client / SSE.
const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: "### skill", memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
  raw_output: '{"verdict":"request_changes"}',
  memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
  specs_read: [],
  log: [
    { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
    { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
  ],
};

// Mutable hook state so a test can change what the drawer sees between renders.
const hookState: {
  trace: RunTrace | undefined;
  isLoading: boolean;
  events: { runId: string; seq: number; kind: string; msg: string; t: string }[];
  streaming: boolean;
} = { trace: TRACE, isLoading: false, events: [], streaming: false };

vi.mock("@/lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: hookState.trace, isLoading: hookState.isLoading }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: hookState.events, running: hookState.streaming }),
}));

import RunTraceDrawer from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  hookState.trace = TRACE;
  hookState.isLoading = false;
  hookState.events = [];
  hookState.streaming = false;
});

// `wrapper` (not inline JSX) so `rerender(ui)` keeps the providers.
function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">{children}</div>
    </NextIntlClientProvider>
  );
}
function renderWithIntl(ui: React.ReactElement) {
  return render(ui, { wrapper: Providers });
}

const event = (seq: number) => ({ runId: "r1", seq, kind: "info", msg: `event number ${seq}`, t: `0${seq}.00` });

describe("A5 Run Trace drawer (smoke)", () => {
  it("renders the trace tabs and stats", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.0600")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});

describe("shared run trace drawer (SPEC-04 AC-46..49)", () => {
  it("AC-46: shows every trace section, both tabs and Copy raw output", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // Expected: each section heading of the trace is present.
    for (const h of ["Configuration", "Stats", "Prompt assembly", "Tool calls", "Findings", "Raw output"]) {
      expect(screen.getByText(h)).toBeInTheDocument();
    }
    // Expected: both tabs are offered.
    expect(screen.getByText("trace")).toBeInTheDocument();
    expect(screen.getByText("log")).toBeInTheDocument();
    // Expected: the footer offers Copy raw output, enabled because raw output exists.
    expect(screen.getByRole("button", { name: /Copy raw output/ })).toBeEnabled();
  });

  it("AC-47: a running run opens on Live log and appends events as they stream", () => {
    hookState.streaming = true;
    hookState.isLoading = true;
    hookState.trace = undefined;
    hookState.events = [1, 2, 3, 4, 5].map(event);
    const { rerender } = renderWithIntl(
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} running onClose={() => {}} />,
    );
    // Expected: the Live log tab is active (its filter input is shown), not the trace.
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
    // Expected: the 5 replayed events are shown.
    for (const n of [1, 2, 3, 4, 5]) expect(screen.getByText(`event number ${n}`)).toBeInTheDocument();
    expect(screen.queryByText("event number 6")).not.toBeInTheDocument();

    hookState.events = [1, 2, 3, 4, 5, 6].map(event);
    rerender(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} running onClose={() => {}} />);
    // Expected: a 6th live event is appended.
    expect(screen.getByText("event number 6")).toBeInTheDocument();
  });

  it("AC-48: when the stream ends the drawer is marked completed and the trace loads", () => {
    hookState.streaming = true;
    hookState.isLoading = true;
    hookState.trace = undefined;
    const { rerender } = renderWithIntl(
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} running onClose={() => {}} />,
    );
    // Expected: while streaming the subtitle says running.
    expect(screen.getByText(/PR #482 · running/)).toBeInTheDocument();

    hookState.streaming = false;
    hookState.isLoading = false;
    hookState.trace = TRACE;
    rerender(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} running onClose={() => {}} />);
    // Expected: the subtitle switches to completed.
    expect(screen.getByText(/PR #482 · completed/)).toBeInTheDocument();
    // Expected: switching to the trace tab shows the loaded trace sections.
    fireEvent.click(screen.getByText("trace"));
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
  });

  it("AC-49: a missing trace shows 'No trace available yet.'", () => {
    hookState.trace = undefined;
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // Expected: the empty note replaces the trace body.
    expect(screen.getByText("No trace available yet.")).toBeInTheDocument();
    // Expected: no section is rendered.
    expect(screen.queryByText("Configuration")).not.toBeInTheDocument();
  });
});
