import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../messages/en/runs.json";
import prReview from "../../../../../../messages/en/prReview.json";
import { finding, lane } from "../fixtures";

const mutate = vi.fn();
vi.mock("@/lib/hooks/reviews", () => ({ useFindingAction: () => ({ mutate, isPending: false }) }));

import { AgentTabs } from "./AgentTabs";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const lanes = [
  lane("r1", "Alpha", "done", [finding("f1", { title: "Leaky auth" })], {}, "Alpha summary"),
  lane("r2", "Beta", "done", [], { score: 60 }),
];

const renderTabs = (onViewTrace = vi.fn()) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs, prReview }}>
      <AgentTabs lanes={lanes} prId="pr1" onViewTrace={onViewTrace} />
    </NextIntlClientProvider>,
  );

describe("AgentTabs", () => {
  it("AC-28 shows a tab per lane with its score and the first lane's summary card", () => {
    renderTabs();
    // Expected: tab labels "Alpha 82" and "Beta 60"; Alpha's summary visible.
    expect(screen.getByRole("button", { name: "Alpha 82" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Beta 60" })).toBeInTheDocument();
    expect(screen.getByText("Alpha summary")).toBeInTheDocument();
  });

  it("AC-29 switching tabs shows the other lane, with the no-summary fallback", () => {
    renderTabs();
    fireEvent.click(screen.getByRole("button", { name: "Beta 60" }));
    // Expected: Beta has no summary and no findings.
    expect(screen.getByText("No summary.")).toBeInTheDocument();
    expect(screen.queryByText("Leaky auth")).not.toBeInTheDocument();
  });

  it("AC-30 finding cards are collapsed and carry a disabled Learn button with its hint", () => {
    renderTabs();
    // Expected: title visible, rationale hidden; Learn disabled; hint text shown.
    expect(screen.getByText("Leaky auth")).toBeInTheDocument();
    expect(screen.queryByText("why")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Leaky auth"));
    expect(screen.getByRole("button", { name: "Learn" })).toBeDisabled();
    expect(screen.getByText("Coming with Memory")).toBeInTheDocument();
  });

  it("AC-31 an expanded finding shows its confidence percentage", () => {
    renderTabs();
    fireEvent.click(screen.getByText("Leaky auth"));
    // Expected: the fixture confidence 0.98 renders as "98% conf".
    expect(screen.getByText("98% conf")).toBeInTheDocument();
  });

  it("AC-31 Accept goes through the finding action mutation with the finding id", () => {
    renderTabs();
    fireEvent.click(screen.getByText("Leaky auth"));
    fireEvent.click(screen.getByRole("button", { name: /accept/i }));
    // Expected: mutate called with the finding id, action and PR id.
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ findingId: "f1", action: "accept", prId: "pr1" }));
  });

  it("View trace reports the selected lane", () => {
    const onViewTrace = vi.fn();
    renderTabs(onViewTrace);
    fireEvent.click(screen.getByRole("button", { name: "View trace" }));
    // Expected: first lane's run id.
    expect(onViewTrace).toHaveBeenCalledWith("r1");
  });
});
