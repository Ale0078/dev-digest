import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import { makeRun, renderWithIntl } from "@/test/ci-fixtures";

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const hooks = vi.hoisted(() => ({
  runs: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/hooks/ci", () => ({
  useCiRuns: () => hooks.runs(),
  useRefreshCi: () => hooks.refresh(),
}));

import { CiRunsView } from "./CiRunsView";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const page = (over: object = {}) => ({
  items: [makeRun()],
  page: 1,
  page_size: 50,
  has_next: false,
  last_synced_at: new Date(Date.now() - 4 * 60_000).toISOString(),
  ...over,
});
const query = (data: unknown, over: object = {}) => ({ data, isLoading: false, isError: false, error: null, refetch: vi.fn(), ...over });
const idleRefresh = { mutate: vi.fn(), isPending: false, error: null };

describe("CiRunsView", () => {
  it("shows Refresh and 'Last synced' and refreshes on click (AC-73)", () => {
    hooks.runs.mockReturnValue(query(page()));
    hooks.refresh.mockReturnValue(idleRefresh);
    renderWithIntl(<CiRunsView />);
    // Expected: the button and a relative sync time render; clicking Refresh calls the mutation.
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(idleRefresh.mutate).toHaveBeenCalledTimes(1);
  });

  it("keeps the stored rows under a refresh error with 'Last synced' (AC-72)", () => {
    hooks.runs.mockReturnValue(query(page()));
    hooks.refresh.mockReturnValue({ ...idleRefresh, error: new ApiError("GitHub is unavailable", 502, "github_unavailable") });
    renderWithIntl(<CiRunsView />);
    // Expected: the error, the sync time and the earlier row are all visible.
    expect(screen.getByRole("alert")).toHaveTextContent("Refresh failed: GitHub is unavailable");
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#5" })).toBeInTheDocument();
  });

  it("shows the empty state with a link to Agents (AC-79)", () => {
    hooks.runs.mockReturnValue(query(page({ items: [], last_synced_at: null })));
    hooks.refresh.mockReturnValue(idleRefresh);
    renderWithIntl(<CiRunsView />);
    // Expected: the empty title and a link to /agents.
    expect(screen.getByText("No CI runs yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Agents" })).toHaveAttribute("href", "/agents");
    expect(screen.getByText("Not synced yet")).toBeInTheDocument();
  });

  it("shows the list error with Retry (AC-82)", () => {
    const refetch = vi.fn();
    hooks.runs.mockReturnValue(query(undefined, { isError: true, error: new Error("500 Internal Server Error"), refetch }));
    hooks.refresh.mockReturnValue(idleRefresh);
    renderWithIntl(<CiRunsView />);
    // Expected: Retry re-sends the list request.
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows a skeleton while loading (AC-81)", () => {
    hooks.runs.mockReturnValue(query(undefined, { isLoading: true }));
    hooks.refresh.mockReturnValue(idleRefresh);
    renderWithIntl(<CiRunsView />);
    // Expected: the loading region is rendered.
    expect(screen.getByRole("status", { name: "Loading CI runs" })).toBeInTheDocument();
  });
});
