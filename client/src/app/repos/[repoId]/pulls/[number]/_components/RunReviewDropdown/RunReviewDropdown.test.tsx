import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../messages/en/prReview.json";
import runs from "../../../../../../../../messages/en/runs.json";
import { ApiError } from "@/lib/api";
import { LAST_AGENT_SET_KEY } from "@/lib/multi-run";

const push = vi.fn();
const mutateAsync = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => ({ repoId: "repoB" }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({
    data: [
      { id: "a1", name: "Security", model: "gpt-4.1", enabled: true },
      { id: "a2", name: "Style", model: "gpt-4.1", enabled: true },
      { id: "a3", name: "Off agent", model: "gpt-4.1", enabled: false },
      { id: "a4", name: "Quick", model: "gpt-4.1", enabled: true },
    ],
  }),
}));
vi.mock("@/lib/hooks/multi-run", () => ({
  useAgentRunEstimates: () => ({
    data: [
      { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06 },
      { agent_id: "a2", duration_ms: null, cost_usd: null },
      { agent_id: "a4", duration_ms: 300, cost_usd: null },
    ],
  }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunReview: () => ({ mutateAsync, isPending: false }),
}));

import { RunReviewDropdown } from "./RunReviewDropdown";

beforeEach(() => {
  mutateAsync.mockResolvedValue({ pr_id: "pr1", runs: [{ run_id: "r1", agent_id: "a1", agent_name: "Security" }], reviews: [], multi_run_id: "m1" });
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

function renderMenu(props: Partial<React.ComponentProps<typeof RunReviewDropdown>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, runs }}>
      <RunReviewDropdown prId="pr1" {...props} />
    </NextIntlClientProvider>,
  );
}
const open = () => fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
const runButton = () => screen.getByRole("button", { name: /Run multi-agent review/ });

describe("RunReviewDropdown (SPEC-04 multi-agent picker)", () => {
  it("renders the trigger label", () => {
    renderMenu();
    // Expected: the closed menu shows only the trigger.
    expect(screen.getByText("Run Review")).toBeInTheDocument();
  });

  it("AC-1: lists enabled agents with a checkbox, name and estimate, and no Run all", () => {
    renderMenu();
    open();
    // Expected: one checkbox per enabled agent, with the estimate in seconds.
    expect(screen.getByRole("checkbox", { name: /Security.*~8\.2s/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Style/ })).toBeInTheDocument();
    // Expected: a disabled agent is not offered.
    expect(screen.queryByText("Off agent")).not.toBeInTheDocument();
    // Expected: there is no "Run all" entry.
    expect(screen.queryByText(/Run all/i)).not.toBeInTheDocument();
  });

  it("a sub-second estimate shows tenths of a second, not ~0s", () => {
    renderMenu();
    open();
    // Expected: 300 ms renders as ~0.3s.
    expect(screen.getByRole("checkbox", { name: /Quick.*~0\.3s/ })).toBeInTheDocument();
  });

  it("AC-12: an agent without history shows an em dash estimate", () => {
    renderMenu();
    open();
    // Expected: unknown estimate is "—".
    expect(screen.getByRole("checkbox", { name: /Style.*—/ })).toBeInTheDocument();
  });

  it("AC-2: preselects every enabled agent, or the last launched set that is still enabled", () => {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify(["a2", "gone"]));
    renderMenu();
    open();
    // Expected: only the stored, still-enabled agent is checked.
    expect(screen.getByRole("checkbox", { name: /Security/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("checkbox", { name: /Style/ })).toHaveAttribute("aria-checked", "true");
  });

  it("AC-2: with nothing stored all enabled agents are checked", () => {
    renderMenu();
    open();
    // Expected: both enabled agents are preselected.
    expect(screen.getByRole("checkbox", { name: /Security/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: /Style/ })).toHaveAttribute("aria-checked", "true");
  });

  it("AC-3/4/5: Clear unchecks all, the label counts the selection and the button disables at 0", () => {
    renderMenu();
    open();
    // Expected: the label shows the selected count.
    expect(runButton()).toHaveTextContent("Run multi-agent review (3)");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    // Expected: every checkbox is unchecked.
    expect(screen.getByRole("checkbox", { name: /Security/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("checkbox", { name: /Style/ })).toHaveAttribute("aria-checked", "false");
    // Expected: count 0 and the run button is disabled.
    expect(runButton()).toHaveTextContent("Run multi-agent review (0)");
    expect(runButton()).toBeDisabled();
  });

  it("AC-6/7: sends one request with only agentIds, stays on the page and offers the multi-agent view", async () => {
    const onRunsStarted = vi.fn();
    renderMenu({ onRunsStarted });
    open();
    fireEvent.click(runButton());
    await screen.findByRole("link", { name: "Open multi-agent view" });
    // Expected: exactly one call whose payload has agentIds and no agentId/all.
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({ prId: "pr1", agentIds: ["a1", "a2", "a4"] });
    // Expected: no navigation happened.
    expect(push).not.toHaveBeenCalled();
    // Expected: the notice links to the results page of the multi-run.
    expect(screen.getByRole("link", { name: "Open multi-agent view" })).toHaveAttribute("href", "/multi-agent/m1");
    // Expected: the parent gets the run ids and the set is remembered.
    expect(onRunsStarted).toHaveBeenCalledWith(["r1"]);
    expect(JSON.parse(window.localStorage.getItem(LAST_AGENT_SET_KEY) ?? "null")).toEqual(["a1", "a2", "a4"]);
  });

  it("AC-8: 'Configure agents…' opens Configure with this PR", () => {
    renderMenu();
    open();
    fireEvent.click(screen.getByRole("button", { name: /Configure agents/ }));
    // Expected: navigation to the Configure page carries the PR id.
    expect(push).toHaveBeenCalledWith("/multi-agent/new?pr=pr1&repo=repoB");
  });

  it("AC-9: warns inside the menu for a merged PR", () => {
    renderMenu({ warnMerged: true });
    open();
    // Expected: the merged warning row is shown, above the agent list.
    const warning = screen.getByText("Already merged — review is informational");
    expect(warning).toBeInTheDocument();
    const firstAgent = screen.getByRole("checkbox", { name: /Security/ });
    expect(warning.compareDocumentPosition(firstAgent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("AC-9: no warning for an open PR", () => {
    renderMenu();
    open();
    // Expected: no merged warning.
    expect(screen.queryByText(/Already merged/)).not.toBeInTheDocument();
  });

  it("AC-18: a start error is shown next to the button and the selection is kept", async () => {
    mutateAsync.mockRejectedValueOnce(new ApiError("Agent is disabled", 422));
    renderMenu();
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: /Security/ }));
    fireEvent.click(runButton());
    // Expected: the API message is shown as an alert.
    expect(await screen.findByRole("alert")).toHaveTextContent("Agent is disabled");
    // Expected: the menu stays open with the same selection.
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Style/ })).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("checkbox", { name: /Security/ })).toHaveAttribute("aria-checked", "false");
  });

  it("closes on Escape", () => {
    renderMenu();
    open();
    fireEvent.keyDown(document, { key: "Escape" });
    // Expected: the panel is gone.
    expect(screen.queryByText("Pick agents to run")).not.toBeInTheDocument();
  });
});
