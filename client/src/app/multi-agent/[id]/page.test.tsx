import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../messages/en/runs.json";
import prReview from "../../../../messages/en/prReview.json";
import { finding, lane } from "./_components/fixtures";

const replace = vi.fn();
const m = vi.hoisted(() => ({ trace: null as string | null, multi: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "m1" }),
  useSearchParams: () => new URLSearchParams(m.trace ? `trace=${m.trace}` : ""),
  useRouter: () => ({ replace, push: vi.fn() }),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/run-trace", () => ({ RunTraceDrawer: ({ runId }: { runId: string }) => <div>drawer:{runId}</div> }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({
    activeRepo: { id: "repo1", full_name: "o/active" },
    repos: [{ id: "repo1", full_name: "o/active" }, { id: "repoB", full_name: "o/pr-repo" }],
  }) }));
vi.mock("@/lib/hooks", () => ({ usePullDetail: () => ({ data: { number: 482, title: "Add webhooks", head_sha: "abc" } }) }));
vi.mock("@/lib/hooks/reviews", () => ({ useFindingAction: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/lib/hooks/multi-run", () => {
  const l1 = lane("r1", "Alpha", "done", [finding("1")]);
  const l2 = lane("r2", "Beta", "running");
  return {
    useMultiRun: () => m.multi,
    useMultiRunLanes: () => ({ lanes: [l1.run, l2.run], reviews: l1.review ? [l1.review] : [], anyRunning: true, isLoading: false }),
  };
});

vi.mock("./_components/AgentTabs", () => ({
  AgentTabs: ({ repoFullName }: { repoFullName?: string | null }) => <div>tabs-repo:{String(repoFullName)}</div>,
}));

import Page from "./page";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  m.trace = null;
});

const renderPage = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ runs, prReview }}>
      <Page />
    </NextIntlClientProvider>,
  );

const found = () => {
  m.multi = { data: { id: "m1", pr_id: "pr1", repo_id: "repoB", created_at: "", run_ids: ["r1", "r2", "gone"] }, isLoading: false, isError: false };
};

describe("multi-agent results page", () => {
  it("AC-41 renders a column per run id present in the lanes list and skips a missing one", () => {
    found();
    renderPage();
    // Expected: Alpha and Beta columns (the "gone" id is skipped, no crash); header says 2 agents.
    expect(screen.getAllByText("Alpha").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Beta").length).toBeGreaterThan(0);
    expect(document.querySelectorAll("section")).toHaveLength(3); // 2 lane columns + Disagreements
    expect(screen.getByText(/2 agents/)).toBeInTheDocument();
    expect(screen.queryByText(/^drawer:/)).not.toBeInTheDocument();
  });

  it("AC-43 an unknown multi-run shows the not-found state with a link to Configure", () => {
    m.multi = { data: undefined, isLoading: false, isError: true };
    renderPage();
    // Expected: not-found title and link to /multi-agent.
    expect(screen.getByText("Multi-agent run not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configure a new run" })).toHaveAttribute("href", "/multi-agent");
  });

  it("AC-50 ?trace=r2 renders the drawer for r2", () => {
    found();
    m.trace = "r2";
    renderPage();
    // Expected: the drawer for r2 only.
    expect(screen.getByText("drawer:r2")).toBeInTheDocument();
  });

  it("AC-44 View trace puts the run in ?trace", () => {
    found();
    renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "View trace" })[0]!);
    // Expected: router.replace to the page with trace=r1.
    expect(replace).toHaveBeenCalledWith("/multi-agent/m1?trace=r1");
  });

  it("AC-31 the Tabs view uses the PR's repo (multi.repo_id), not the stored active repo", () => {
    found();
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    // Expected: repo_id=repoB resolves to o/pr-repo, never the active repo o/active.
    expect(screen.getByText("tabs-repo:o/pr-repo")).toBeInTheDocument();
  });
});
