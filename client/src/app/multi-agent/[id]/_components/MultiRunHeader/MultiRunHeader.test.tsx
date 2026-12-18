import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../../messages/en/runs.json";
import { MultiRunHeader } from "./MultiRunHeader";

afterEach(cleanup);

const renderHeader = (onModeChange = vi.fn(), mode: "columns" | "tabs" = "columns", costUsd: number | null = 0.2) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <MultiRunHeader prId="pr1" repoId="repoB" prNumber={482} prTitle="Add webhooks" laneCount={4} durationMs={8200} costUsd={costUsd} mode={mode} onModeChange={onModeChange} />
    </NextIntlClientProvider>,
  );

describe("MultiRunHeader", () => {
  it("AC-24 shows the PR, agent count, parallel duration and summed cost", () => {
    renderHeader();
    // Expected: "#482", "4 agents", "8.2s total" and "$0.2000" appear.
    expect(screen.getByText(/#482/)).toBeInTheDocument();
    expect(screen.getByText(/4 agents/)).toBeInTheDocument();
    expect(screen.getByText(/8\.2s total/)).toBeInTheDocument();
    expect(screen.getByText(/\$0\.2000/)).toBeInTheDocument();
  });

  it("AC-12 an all-unknown total cost shows an em dash, never $0", () => {
    renderHeader(vi.fn(), "columns", null);
    // Expected: the meta line has "—" for cost and no "$0".
    expect(screen.getByText(/fan-out via worktrees/)).toHaveTextContent(/total · —/);
    expect(screen.queryByText(/\$0/)).not.toBeInTheDocument();
  });

  it("links back to Configure run with the PR and its repo preselected", () => {
    renderHeader();
    // Expected: href carries ?pr=pr1&repo=repoB.
    expect(screen.getByRole("link", { name: "Configure run" })).toHaveAttribute("href", "/multi-agent/new?pr=pr1&repo=repoB");
  });

  it("AC-25 switches the view with aria-pressed buttons", () => {
    const onModeChange = vi.fn();
    renderHeader(onModeChange);
    // Expected: Columns pressed, Tabs not; clicking Tabs reports "tabs".
    expect(screen.getByRole("button", { name: "Columns" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tabs" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    expect(onModeChange).toHaveBeenCalledWith("tabs");
  });
});
