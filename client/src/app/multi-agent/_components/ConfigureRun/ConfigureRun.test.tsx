import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../messages/en/runs.json";
import { ApiError } from "@/lib/api";
import { LAST_AGENT_SET_KEY } from "@/lib/multi-run";

const push = vi.fn();
const replace = vi.fn();
const mutateAsync = vi.fn();
const setRepoId = vi.fn();
const mocks = vi.hoisted(() => ({ pr: "pr1" as string | null, repo: null as string | null, active: "repo1" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => {
    const q = new URLSearchParams();
    if (mocks.pr) q.set("pr", mocks.pr);
    if (mocks.repo) q.set("repo", mocks.repo);
    return q;
  },
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({
    activeRepo: { id: mocks.active },
    repos: [{ id: "repo1" }, { id: "repoB" }],
    setRepoId,
  }),
}));
vi.mock("@/lib/hooks", () => ({
  usePulls: (repoId?: string) => ({
    data:
      repoId === "repoB"
        ? [{ id: "prB", number: 7, title: "B's PR" }]
        : [
            { id: "pr1", number: 482, title: "Add Stripe webhooks" },
            { id: "pr2", number: 483, title: "Fix typo" },
          ],
  }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({
    data: [
      { id: "a1", name: "Security", description: "Finds <b>vulns</b>", enabled: true },
      { id: "a2", name: "Style", description: "Checks style", enabled: true },
      { id: "a3", name: "Perf", description: "Checks speed", enabled: true },
      { id: "a4", name: "Docs", description: "Checks docs", enabled: true },
      { id: "a5", name: "Off", description: "disabled", enabled: false },
    ],
  }),
}));
vi.mock("@/lib/hooks/multi-run", () => ({
  useAgentRunEstimates: () => ({
    data: [
      { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06 },
      { agent_id: "a2", duration_ms: 7400, cost_usd: 0.05 },
      { agent_id: "a3", duration_ms: 6900, cost_usd: 0.04 },
      { agent_id: "a4", duration_ms: 7100, cost_usd: 0.05 },
    ],
  }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunReview: () => ({ mutateAsync, isPending: false }),
}));

import { ConfigureRun } from "./ConfigureRun";

beforeEach(() => {
  mocks.pr = "pr1";
  mocks.repo = null;
  mocks.active = "repo1";
  mutateAsync.mockResolvedValue({ pr_id: "pr1", runs: [], reviews: [], multi_run_id: "m1" });
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <ConfigureRun />
    </NextIntlClientProvider>,
  );
}
const runButton = () => screen.getByRole("button", { name: /Run multi-agent review/ });
const box = (name: RegExp) => screen.getByRole("checkbox", { name });

describe("ConfigureRun (SPEC-04)", () => {
  it("AC-20: without a PR shows 'Pick a pull request first' and a disabled run button", () => {
    mocks.pr = null;
    setup();
    // Expected: the empty state replaces the agent cards.
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    // Expected: AC-5 the run button is disabled.
    expect(runButton()).toBeDisabled();
  });

  it("AC-20: a PR id that is not in the active repo counts as no PR", () => {
    mocks.pr = "foreign";
    setup();
    // Expected: the empty state is shown for an unknown id.
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
  });

  it("AC-8: ?repo=B switches the active repo, and B's PR from ?pr= is preselected", () => {
    mocks.repo = "repoB";
    mocks.pr = "prB";
    mocks.active = "repoB"; // the stored repo follows after setRepoId (simulated)
    setup();
    // Expected: the active repo was asked to change when it differed, and the PR is selected.
    expect(screen.queryByText("Pick a pull request first")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("prB");
  });

  it("AC-8: with stored repo A and ?repo=B the repo is switched to B", () => {
    mocks.repo = "repoB";
    mocks.pr = "prB";
    setup();
    // Expected: setRepoId("repoB") is called; unknown repos would be ignored.
    expect(setRepoId).toHaveBeenCalledWith("repoB");
  });

  it("AC-21: the selector lists '#n · title' and choosing a PR updates the address", () => {
    setup();
    // Expected: options use the "#number · title" label.
    expect(screen.getByRole("option", { name: "#482 · Add Stripe webhooks" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "pr2" } });
    // Expected: the PR is written into the address, not navigated away.
    expect(replace).toHaveBeenCalledWith("/multi-agent/new?pr=pr2&repo=repo1");
  });

  it("AC-21: a card shows the name, the description as plain text and the estimate", () => {
    setup();
    // Expected: name and estimate in one card.
    const card = box(/Security/).closest("label") as HTMLElement;
    expect(card).toHaveTextContent("Security");
    expect(card).toHaveTextContent("8.2s · $0.0600");
    // Expected: HTML in a description is shown as text, not rendered.
    expect(screen.getByText("Finds <b>vulns</b>")).toBeInTheDocument();
    // Expected: a disabled agent has no card.
    expect(screen.queryByText("Off")).not.toBeInTheDocument();
  });

  it("AC-13: the total is the slowest duration and the summed cost with 'parallel fan-out'", () => {
    setup();
    // Expected: max 8.2s, sum $0.2000 (existing shared cost format).
    expect(screen.getByText("≈ 8.2s · $0.2000 · parallel fan-out")).toBeInTheDocument();
    fireEvent.click(box(/Security/));
    // Expected: unchecking the slowest agent lowers the total (7.4s, 0.05+0.04+0.05).
    expect(screen.getByText("≈ 7.4s · $0.1400 · parallel fan-out")).toBeInTheDocument();
  });

  it("AC-2/4: preselects the last launched set and labels the button with the count", () => {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify(["a2", "a3", "gone"]));
    setup();
    // Expected: only the remembered, still-enabled agents are checked.
    expect(box(/Security/)).toHaveAttribute("aria-checked", "false");
    expect(box(/Style/)).toHaveAttribute("aria-checked", "true");
    expect(box(/Perf/)).toHaveAttribute("aria-checked", "true");
    // Expected: the label counts them.
    expect(runButton()).toHaveTextContent("Run multi-agent review (2)");
  });

  it("AC-22/5: Select all checks every enabled agent; unchecking all disables the button", () => {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify(["a2"]));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    // Expected: all four enabled agents are selected.
    expect(runButton()).toHaveTextContent("Run multi-agent review (4)");
    for (const n of [/Security/, /Style/, /Perf/, /Docs/]) fireEvent.click(box(n));
    // Expected: with 0 agents the button is disabled.
    expect(runButton()).toBeDisabled();
  });

  it("AC-23: a launch sends only agentIds, remembers the set and opens the results page", async () => {
    setup();
    fireEvent.click(runButton());
    await vi.waitFor(() => expect(push).toHaveBeenCalled());
    // Expected: one request with the selected ids.
    expect(mutateAsync).toHaveBeenCalledWith({ prId: "pr1", agentIds: ["a1", "a2", "a3", "a4"] });
    // Expected: navigation to the results page of the new multi-run.
    expect(push).toHaveBeenCalledWith("/multi-agent/m1");
    // Expected: the set is stored for the next launch.
    expect(JSON.parse(window.localStorage.getItem(LAST_AGENT_SET_KEY) ?? "null")).toEqual(["a1", "a2", "a3", "a4"]);
  });

  it("AC-18: a start error is shown inline, nothing navigates and the selection is kept", async () => {
    mutateAsync.mockRejectedValueOnce(new ApiError("Agent is disabled", 422));
    setup();
    fireEvent.click(box(/Security/));
    fireEvent.click(runButton());
    // Expected: the message is shown as an alert.
    expect(await screen.findByRole("alert")).toHaveTextContent("Agent is disabled");
    // Expected: no navigation, same selection (Security still unchecked).
    expect(push).not.toHaveBeenCalled();
    expect(box(/Security/)).toHaveAttribute("aria-checked", "false");
    expect(within(screen.getByRole("alert")).queryByRole("checkbox")).not.toBeInTheDocument();
  });
});
