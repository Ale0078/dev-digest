import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { makeInstallation, makeRun, renderWithIntl } from "@/test/ci-fixtures";

const hooks = vi.hoisted(() => ({
  overview: vi.fn(),
  refresh: vi.fn(),
  update: vi.fn(),
}));
const idle = () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null });
vi.mock("@/lib/hooks/ci", () => ({
  useAgentCi: (...a: unknown[]) => hooks.overview(...a),
  useRefreshCi: () => hooks.refresh(),
  useCiPreview: () => idle(),
  useExportCi: () => idle(),
  useExportCiZip: () => idle(),
}));
vi.mock("@/lib/hooks/agents", () => ({ useUpdateAgent: () => hooks.update() }));
vi.mock("@/lib/hooks/core", () => ({
  useRepos: () => ({ data: [{ id: "r1", full_name: "acme/payments-api" }], isLoading: false }),
}));

import { CiTab } from "./CiTab";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openrouter",
  model: "openai/gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "warning",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const runs = (items: ReturnType<typeof makeRun>[] = [], over: object = {}) => ({
  items,
  page: 1,
  page_size: 20,
  has_next: false,
  last_synced_at: new Date(Date.now() - 4 * 60_000).toISOString(),
  ...over,
});
const overview = (data: object | undefined, over: object = {}) => ({
  data,
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
  ...over,
});
const withRow = (inst = makeInstallation(), latest: ReturnType<typeof makeRun> | null = null) => ({
  ...inst,
  latest_run: latest,
});

beforeEach(() => {
  hooks.refresh.mockReturnValue({ mutate: vi.fn(), isPending: false, error: null });
  hooks.update.mockReturnValue({ mutate: vi.fn(), isPending: false, variables: undefined });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CiTab · installations", () => {
  it("shows two rows with their values and 'No runs yet' for a row without runs (AC-51)", () => {
    const latest = makeRun({ status: "done", verdict: "request_changes", findings_count: 2 });
    hooks.overview.mockReturnValue(
      overview({
        installations: [
          withRow(makeInstallation({ id: "i1", repo: "acme/payments-api" }), latest),
          withRow(makeInstallation({ id: "i2", repo: "acme/billing-worker", pr_url: null })),
        ],
        taken_repos: [],
        runs: runs(),
      }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: both repositories, the target, install date text and the first row's status, verdict and PR link.
    expect(screen.getByText("acme/payments-api")).toBeInTheDocument();
    expect(screen.getByText("acme/billing-worker")).toBeInTheDocument();
    expect(screen.getAllByText("GitHub Actions")).toHaveLength(2);
    expect(screen.getAllByText(/^Installed /)).toHaveLength(2);
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    expect(screen.getByText("Changes requested")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Export PR" })).toHaveLength(1);
    // Expected: the row without runs says so.
    expect(screen.getByText("No runs yet")).toBeInTheDocument();
  });

  it("reads 'Active in 2 repos' with two installations (AC-52)", () => {
    hooks.overview.mockReturnValue(
      overview({
        installations: [withRow(makeInstallation({ id: "i1" })), withRow(makeInstallation({ id: "i2", repo: "acme/b" }))],
        taken_repos: [],
        runs: runs(),
      }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the badge next to the heading shows the count.
    expect(screen.getByText("CI deployment")).toBeInTheDocument();
    expect(screen.getByText("Active in 2 repos")).toBeInTheDocument();
  });

  it("opens the wizard prefilled when 'Update CI config' is clicked (AC-53)", () => {
    hooks.overview.mockReturnValue(
      overview({
        installations: [withRow(makeInstallation({ triggers: ["reopened"], post_as: "pr_comment" }))],
        taken_repos: [],
        runs: runs(),
      }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    fireEvent.click(screen.getByRole("button", { name: "Update CI config" }));
    // Expected: the wizard shows the installation's repository preselected.
    expect(within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox")).toHaveValue(
      "acme/payments-api",
    );
  });

  it("opens the wizard empty from 'Add repository' (AC-54)", () => {
    hooks.overview.mockReturnValue(overview({ installations: [withRow()], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    fireEvent.click(screen.getByRole("button", { name: "Add repository" }));
    // Expected: the wizard is at Target with nothing selected.
    expect(within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox")).toHaveValue("");
  });

  it("shows the empty state with a button that opens the wizard (AC-55)", () => {
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the empty text and the button; clicking opens the wizard.
    expect(screen.getByText(/Not deployed to CI yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Export to CI" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("notes that fork pull requests are not reviewed (AC-56)", () => {
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the fork note is on the tab.
    expect(screen.getByText("Pull requests from forks are not reviewed in CI.")).toBeInTheDocument();
  });

  it("shows an installation's own error and the others' data (AC-57)", () => {
    hooks.overview.mockReturnValue(
      overview({
        installations: [
          withRow(makeInstallation({ id: "i1", repo: "acme/gone", last_error: { code: "github_error", message: "Not Found" } })),
          withRow(makeInstallation({ id: "i2", repo: "acme/ok" }), makeRun({ findings_count: 1 })),
        ],
        taken_repos: [],
        runs: runs(),
      }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the failing row shows its error, the other row still shows its run.
    expect(screen.getByRole("alert")).toHaveTextContent("Not Found");
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
  });

  it("shows the Actions-read message for the actions-permission error (AC-74)", () => {
    hooks.overview.mockReturnValue(
      overview({
        installations: [
          withRow(makeInstallation({ last_error: { code: "github_actions_forbidden", message: "forbidden" } })),
        ],
        taken_repos: [],
        runs: runs(),
      }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the dedicated message replaces the raw one.
    expect(screen.getByRole("alert")).toHaveTextContent("Your GitHub token can't read Actions runs — add Actions: read");
  });
});

describe("CiTab · refresh and history", () => {
  it("shows Refresh and 'Last synced' and refreshes on click (AC-73)", () => {
    const refresh = { mutate: vi.fn(), isPending: false, error: null };
    hooks.refresh.mockReturnValue(refresh);
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: a relative sync time is shown; Refresh starts the mutation.
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(refresh.mutate).toHaveBeenCalledTimes(1);
  });

  it("keeps the stored history under a refresh error (AC-72)", () => {
    hooks.refresh.mockReturnValue({ mutate: vi.fn(), isPending: false, error: new Error("GitHub is unavailable") });
    hooks.overview.mockReturnValue(
      overview({ installations: [withRow()], taken_repos: [], runs: runs([makeRun()]) }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: the error, the sync time and the earlier run are shown together.
    expect(screen.getByText("Refresh failed: GitHub is unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#5" })).toBeInTheDocument();
  });

  it("renders the history with nine columns and pages at 20 rows (AC-80)", () => {
    const items = Array.from({ length: 21 }, (_, i) => makeRun({ id: `r${i}`, pr_number: 200 - i }));
    hooks.overview.mockReturnValue(
      overview({ installations: [withRow()], taken_repos: [], runs: runs(items, { has_next: true }) }),
    );
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: nine columns (no agent), 20 rows and a next-page control.
    expect(screen.getAllByRole("columnheader")).toHaveLength(9);
    expect(screen.getAllByRole("row")).toHaveLength(21);
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(hooks.overview).toHaveBeenLastCalledWith("ag1", 2);
  });
});

describe("CiTab · Fail CI on", () => {
  it("shows the selector with four options and the agent's value selected (AC-58)", () => {
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    const select = within(screen.getByRole("group", { name: "Fail CI on" })).getByRole("combobox");
    // Expected: four options and the agent's current value ("warning") selected.
    expect(within(select).getAllByRole("option")).toHaveLength(4);
    expect(select).toHaveValue("warning");
  });

  it("saves the change on the agent and shows the notice when an installation exists (AC-61)", () => {
    const mutate = vi.fn((_v: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
    hooks.update.mockReturnValue({ mutate, isPending: false, variables: undefined });
    hooks.overview.mockReturnValue(overview({ installations: [withRow()], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    expect(screen.queryByText(/Applies in CI after you update/)).toBeNull();
    fireEvent.change(within(screen.getByRole("group", { name: "Fail CI on" })).getByRole("combobox"), {
      target: { value: "any" },
    });
    // Expected: the agent is patched with the new gate and the notice appears.
    expect(mutate).toHaveBeenCalledWith({ id: "ag1", patch: { ci_fail_on: "any" } }, expect.any(Object));
    expect(screen.getByText("Applies in CI after you update the CI config and merge its PR")).toBeInTheDocument();
  });

  it("shows no notice after saving when there is no installation (AC-61)", () => {
    const mutate = vi.fn((_v: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
    hooks.update.mockReturnValue({ mutate, isPending: false, variables: undefined });
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    fireEvent.change(within(screen.getByRole("group", { name: "Fail CI on" })).getByRole("combobox"), {
      target: { value: "never" },
    });
    // Expected: nothing to apply it to, so no notice.
    expect(screen.queryByText(/Applies in CI after you update/)).toBeNull();
  });
});

describe("CiTab · wizard focus", () => {
  it("closes the wizard with Escape and returns focus to 'Add to CI' (AC-50)", () => {
    hooks.overview.mockReturnValue(overview({ installations: [], taken_repos: [], runs: runs() }));
    renderWithIntl(<CiTab agent={AGENT} />);
    const opener = screen.getByRole("button", { name: "Add to CI" });
    fireEvent.click(opener);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    // Expected: the wizard is gone and the opener has focus.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });
});

describe("CiTab · loading and error", () => {
  it("shows the load error with Retry", () => {
    const refetch = vi.fn();
    hooks.overview.mockReturnValue(overview(undefined, { isError: true, error: new Error("500 Internal Server Error"), refetch }));
    renderWithIntl(<CiTab agent={AGENT} />);
    // Expected: Retry re-sends the request.
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
