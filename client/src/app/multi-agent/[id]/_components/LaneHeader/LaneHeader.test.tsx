import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../messages/en/runs.json";
import { lane } from "../fixtures";
import { LaneHeader } from "./LaneHeader";

afterEach(cleanup);

const renderLane = (l: ReturnType<typeof lane>) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <LaneHeader lane={l} />
    </NextIntlClientProvider>,
  );

describe("LaneHeader", () => {
  it("done lane shows the name, duration · cost and the score", () => {
    renderLane(lane("r1", "Security", "done"));
    // Expected: name, "8.2s · $0.0600" and score 82.
    expect(screen.getByText("Security")).toBeInTheDocument();
    expect(screen.getByText("8.2s · $0.0600")).toBeInTheDocument();
    expect(screen.getByText("82")).toBeInTheDocument();
  });

  it("running lane shows the running word and no score", () => {
    renderLane(lane("r1", "Security", "running"));
    // Expected: "running" text, no score ring.
    expect(screen.getByText("running")).toBeInTheDocument();
    expect(screen.queryByText("82")).not.toBeInTheDocument();
  });

  it("failed lane shows the status word and the error, no ring", () => {
    renderLane(lane("r1", "Security", "failed", [], { error: "LLM timeout" }));
    // Expected: "failed" and the error text; no score.
    expect(screen.getByText("failed")).toBeInTheDocument();
    expect(screen.getByText("LLM timeout")).toBeInTheDocument();
    expect(screen.queryByText("82")).not.toBeInTheDocument();
  });

  it("done lane without a score shows a dash", () => {
    renderLane(lane("r1", "Security", "done", [], { score: null }));
    // Expected: a dash placeholder for the ring.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("a deleted agent falls back to the placeholder name", () => {
    renderLane(lane("r1", null, "done"));
    // Expected: "Deleted agent".
    expect(screen.getByText("Deleted agent")).toBeInTheDocument();
  });
});
