import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../messages/en/runs.json";

const push = vi.fn();
const m = vi.hoisted(() => ({
  q: { data: [] as unknown[] | undefined, isLoading: false, isError: false },
  repoId: "repo1" as string | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: m.repoId ? { id: m.repoId } : null }),
}));
vi.mock("@/lib/hooks/multi-run", () => ({ useMultiRuns: () => m.q }));

import { RecentRuns } from "./RecentRuns";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  m.q = { data: [], isLoading: false, isError: false };
  m.repoId = "repo1";
});

const row = (over: Record<string, unknown> = {}) => ({
  id: "m1", pr_id: "pr1", repo_id: "repo1", pr_number: 482, pr_title: "Add Stripe webhooks",
  created_at: "2026-12-18T10:00:00.000Z", agent_count: 3, running_count: 0, failed_count: 0, ...over,
});

const renderList = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs }}>
      <RecentRuns />
    </NextIntlClientProvider>,
  );

describe("RecentRuns", () => {
  it("AC-51/52/53 lists each run as a link to its results with PR, agent count and status", () => {
    m.q = {
      data: [
        row(),
        row({ id: "m2", pr_number: 7, pr_title: "Fix typo", agent_count: 1, running_count: 1 }),
        row({ id: "m3", pr_number: 8, pr_title: "Refactor", agent_count: 2, failed_count: 2 }),
      ],
      isLoading: false,
      isError: false,
    };
    renderList();
    const link = screen.getByRole("link", { name: /#482 · Add Stripe webhooks/ });
    // Expected: the row opens the results page of that multi-run and shows count and status.
    expect(link).toHaveAttribute("href", "/multi-agent/m1");
    expect(link).toHaveTextContent("3 agents");
    expect(link).toHaveTextContent("done");
    // Expected: a running run says running; a run with failed lanes says "{n} failed".
    expect(screen.getByRole("link", { name: /#7 · Fix typo/ })).toHaveTextContent("running");
    expect(screen.getByRole("link", { name: /#7 · Fix typo/ })).toHaveTextContent("1 agent");
    expect(screen.getByRole("link", { name: /#8 · Refactor/ })).toHaveTextContent("2 failed");
  });

  it("AC-54 the New run button opens Configure run with the active repo", () => {
    m.q = { data: [row()], isLoading: false, isError: false };
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "New multi-agent run" }));
    // Expected: navigation to the configure route carrying ?repo=.
    expect(push).toHaveBeenCalledWith("/multi-agent/new?repo=repo1");
  });

  it("AC-51 shows a skeleton while loading and no empty state", () => {
    m.q = { data: undefined, isLoading: true, isError: false };
    renderList();
    // Expected: skeleton rows, neither the empty title nor links.
    expect(screen.getByTestId("recent-runs-skeleton")).toBeInTheDocument();
    expect(screen.queryByText("No multi-agent runs yet")).not.toBeInTheDocument();
  });

  it("AC-55 an empty list shows the empty state with a working button", () => {
    renderList();
    // Expected: the empty title is shown and its CTA starts a new run.
    expect(screen.getByText("No multi-agent runs yet")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "New multi-agent run" });
    fireEvent.click(buttons[buttons.length - 1]!);
    expect(push).toHaveBeenCalledWith("/multi-agent/new?repo=repo1");
  });

  it("shows an inline error when the list fails to load", () => {
    m.q = { data: undefined, isLoading: false, isError: true };
    renderList();
    // Expected: an alert with the error text.
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load multi-agent runs.");
  });
});
