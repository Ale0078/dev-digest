import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Agent, CiFile } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { renderWithIntl } from "@/test/ci-fixtures";

const hooks = vi.hoisted(() => ({
  preview: {} as Record<string, unknown>,
  exportPr: {} as Record<string, unknown>,
  exportZip: {} as Record<string, unknown>,
  repos: {} as Record<string, unknown>,
  saveBlob: vi.fn(),
}));
vi.mock("@/lib/hooks/ci", () => ({
  useCiPreview: () => hooks.preview,
  useExportCi: () => hooks.exportPr,
  useExportCiZip: () => hooks.exportZip,
}));
vi.mock("@/lib/hooks/core", () => ({ useRepos: () => hooks.repos }));
vi.mock("@/lib/ci", async (orig) => ({ ...(await orig<typeof import("@/lib/ci")>()), saveBlob: hooks.saveBlob }));

import { ExportCiWizard } from "./ExportCiWizard";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openrouter",
  model: "openai/gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const WORKFLOW = ".github/workflows/devdigest-security-reviewer.yml";
const FILES: CiFile[] = [
  { path: ".devdigest/agents/security-reviewer.yaml", contents: "name: Security Reviewer\n", editable: false },
  { path: ".devdigest/skills/a.md", contents: "### a\n", editable: false },
  { path: ".devdigest/skills/b.md", contents: "### b\n", editable: false },
  { path: ".devdigest/memory.jsonl", contents: "", editable: false },
  { path: ".devdigest/runner/index.js", contents: "console.log(1)", editable: false },
  { path: WORKFLOW, contents: "name: DevDigest\non:\n  pull_request:\n    types: [opened, synchronize]\n", editable: true },
];

const mutation = (over: Record<string, unknown> = {}) => ({
  mutate: vi.fn(),
  isPending: false,
  isError: false,
  error: null,
  ...over,
});
const repo = (full_name: string) => ({ id: full_name, full_name, owner: "acme", name: full_name.split("/")[1] });

beforeEach(() => {
  hooks.preview = mutation({
    mutate: vi.fn((_b: unknown, o?: { onSuccess?: (d: unknown) => void }) => o?.onSuccess?.({ files: FILES })),
  });
  hooks.exportPr = mutation();
  hooks.exportZip = mutation();
  hooks.repos = { data: [repo("acme/payments-api"), repo("acme/billing-worker")], isLoading: false };
  hooks.saveBlob.mockReset();
});
afterEach(cleanup);

const open = (over: Partial<Parameters<typeof ExportCiWizard>[0]> = {}) =>
  renderWithIntl(<ExportCiWizard agent={AGENT} installedRepos={[]} otherAgents={[]} initial={null} onClose={vi.fn()} {...over} />);

const cont = () => screen.getByRole("button", { name: /Continue/ });
const pick = (full: string) =>
  fireEvent.change(within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox"), {
    target: { value: full },
  });
const toConfigure = () => {
  pick("acme/payments-api");
  fireEvent.click(cont());
};
const toPreview = () => {
  toConfigure();
  fireEvent.click(cont());
};
const toInstall = () => {
  toPreview();
  fireEvent.click(cont());
};
const mutateOf = (m: unknown) => (m as { mutate: ReturnType<typeof vi.fn> }).mutate;

describe("ExportCiWizard · Target", () => {
  it("renders Target · Configure · Preview · Install in order with Target active (AC-1)", () => {
    open();
    const names = ["Target", "Configure", "Preview", "Install"].map((n) => screen.getByText(n));
    // Expected: the four step labels appear in document order.
    for (let i = 0; i < names.length - 1; i++) {
      expect(names[i]!.compareDocumentPosition(names[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Expected: the Target step body is shown.
    expect(screen.getByRole("radiogroup", { name: "CI target" })).toBeInTheDocument();
  });

  it("makes only GitHub Actions selectable; the others are 'Coming soon' (AC-2)", () => {
    open();
    const radios = within(screen.getByRole("radiogroup", { name: "CI target" })).getAllByRole("radio");
    // Expected: four cards; GitHub Actions is the only enabled one and is checked and recommended.
    expect(radios).toHaveLength(4);
    expect(radios.filter((r) => !(r as HTMLButtonElement).disabled)).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /GitHub Actions/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("recommended")).toBeInTheDocument();
    expect(screen.getAllByText("Coming soon")).toHaveLength(3);
  });

  it("lists the workspace repositories in a picker with no free-text entry (AC-3)", () => {
    open();
    const picker = within(screen.getByRole("group", { name: "Target repository" }));
    // Expected: a placeholder plus the two workspace repositories, and no text box.
    expect(picker.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Select a repository",
      "acme/payments-api — Install",
      "acme/billing-worker — Install",
    ]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("disables Continue and explains it for a non-OpenRouter agent (AC-5)", () => {
    open({ agent: { ...AGENT, provider: "openai" } });
    pick("acme/payments-api");
    // Expected: the message is shown and Continue stays disabled.
    expect(screen.getByText("CI supports OpenRouter agents only")).toBeInTheDocument();
    expect(cont()).toBeDisabled();
  });

  it("labels the agent's own repository Update and the others Install; Continue stays enabled (AC-7)", () => {
    open({ installedRepos: ["acme/payments-api"] });
    const picker = within(screen.getByRole("group", { name: "Target repository" }));
    // Expected: Update for the installed repository, Install for the other.
    expect(picker.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Select a repository",
      "acme/payments-api — Update",
      "acme/billing-worker — Install",
    ]);
    for (const full of ["acme/payments-api", "acme/billing-worker"]) {
      pick(full);
      expect(cont()).toBeEnabled();
    }
  });

  it("names the other agents in the repository as information, without blocking (AC-83)", () => {
    open({
      otherAgents: [
        { repo: "acme/billing-worker", agent_name: "B" },
        { repo: "acme/billing-worker", agent_name: "C" },
      ],
    });
    pick("acme/billing-worker");
    // Expected: an info line lists both agents; Continue is enabled.
    expect(screen.getByText("Also in CI in acme/billing-worker: B, C")).toBeInTheDocument();
    expect(cont()).toBeEnabled();
    pick("acme/payments-api");
    // Expected: no line for a repository without other agents.
    expect(screen.queryByText(/Also in CI in/)).toBeNull();
  });

  it("is prefilled with an installation's values (AC-53)", () => {
    open({ initial: { repo: "acme/billing-worker", triggers: ["reopened"], postAs: "none" } });
    const picker = within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox");
    // Expected: the repository is preselected and Continue is enabled.
    expect(picker).toHaveValue("acme/billing-worker");
    expect(cont()).toBeEnabled();
    fireEvent.click(cont());
    // Expected: Configure shows the installation's trigger and post mode.
    expect(screen.getByRole("checkbox", { name: "pull_request: reopened" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "pull_request: opened" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: /None/ })).toBeChecked();
  });

  it("opens at Target with no repository selected (AC-54)", () => {
    open();
    // Expected: the picker is empty and Continue is disabled.
    expect(within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox")).toHaveValue("");
    expect(cont()).toBeDisabled();
  });
});

describe("ExportCiWizard · Configure", () => {
  it("preselects opened and synchronize but not reopened (AC-8)", () => {
    open();
    toConfigure();
    // Expected: two chips checked, reopened unchecked.
    expect(screen.getByRole("checkbox", { name: "pull_request: opened" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "pull_request: synchronize" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "pull_request: reopened" })).toHaveAttribute("aria-checked", "false");
  });

  it("disables Continue when every trigger is unchecked (AC-9)", () => {
    open();
    toConfigure();
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request: opened" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request: synchronize" }));
    // Expected: the message shows and Continue is disabled.
    expect(screen.getByText("Select at least one trigger")).toBeInTheDocument();
    expect(cont()).toBeDisabled();
  });

  it("offers three post modes with GitHub review preselected and recommended (AC-10)", () => {
    open();
    toConfigure();
    const group = within(screen.getByRole("radiogroup", { name: "Post results as" }));
    // Expected: three radios; GitHub review is checked and carries the badge.
    expect(group.getAllByRole("radio")).toHaveLength(3);
    expect(group.getByRole("radio", { name: /GitHub review/ })).toBeChecked();
    expect(group.getByText("recommended")).toBeInTheDocument();
  });

  it("lists both secrets as a static checklist without a status (AC-11)", () => {
    open();
    toConfigure();
    // Expected: both names and the Actions-provided note; no "not set" or "ready" status.
    expect(screen.getByText("OPENROUTER_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("GITHUB_TOKEN")).toBeInTheDocument();
    expect(screen.getByText("Provided by GitHub Actions")).toBeInTheDocument();
    expect(screen.queryByText(/not set/i)).toBeNull();
    expect(screen.queryByText(/^ready$/i)).toBeNull();
  });

  it("shows the merge-blocking hint without claiming a GitHub App is required (AC-12)", () => {
    open();
    toConfigure();
    const hint = screen.getByText(/required status check|require that status check/i, { exact: false });
    // Expected: it mentions branch protection and says no GitHub App is needed.
    expect(hint).toHaveTextContent(/branch protection/);
    expect(hint).toHaveTextContent(/No GitHub App needed/);
    expect(hint.textContent).not.toMatch(/requires a GitHub App|GitHub App is required/i);
  });
});

describe("ExportCiWizard · Preview", () => {
  it("shows a loading state with Continue disabled while the preview is pending (AC-14)", () => {
    hooks.preview = mutation({ isPending: true });
    open();
    toPreview();
    // Expected: the loading region is visible and Continue is disabled.
    expect(screen.getByRole("status", { name: "Generating…" })).toBeInTheDocument();
    expect(cont()).toBeDisabled();
  });

  it("sends the Configure choices and lists every returned path with the workflow selected (AC-15)", () => {
    open();
    toPreview();
    // Expected: the preview request carries repo, triggers and post mode.
    expect(mutateOf(hooks.preview)).toHaveBeenCalledWith(
      { repo: "acme/payments-api", triggers: ["opened", "synchronize"], post_as: "github_review" },
      expect.any(Object),
    );
    // Expected: all six paths are listed and the workflow content is visible.
    for (const f of FILES) expect(screen.getByRole("button", { name: new RegExp(f.path.replace(/[.\\/]/g, "\\$&")) })).toBeInTheDocument();
    const editor = within(screen.getByRole("group", { name: "Workflow file contents" })).getByRole("textbox");
    expect(editor).toHaveValue(FILES[5]!.contents);
  });

  it("makes only the workflow editable (AC-17)", () => {
    open();
    toPreview();
    // Expected: one editable badge and a textarea while the workflow is selected.
    expect(screen.getAllByText("editable")).toHaveLength(1);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /memory\.jsonl/ }));
    // Expected: a read-only file shows no text area.
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("disables Continue and names the line of invalid YAML (AC-18)", () => {
    open();
    toPreview();
    const editor = within(screen.getByRole("group", { name: "Workflow file contents" })).getByRole("textbox");
    fireEvent.change(editor, { target: { value: "name: x\non:\n  pull_request:\n    types: [opened\njobs: {}\n" } });
    // Expected: the parse error cites a line number and Continue is disabled.
    expect(screen.getByRole("alert")).toHaveTextContent(/Invalid YAML on line \d+/);
    expect(cont()).toBeDisabled();
  });

  it("asks before discarding manual edits when a Configure setting changed; cancel keeps them (AC-19)", () => {
    open();
    toPreview();
    const editor = () => within(screen.getByRole("group", { name: "Workflow file contents" })).getByRole("textbox");
    fireEvent.change(editor(), { target: { value: "name: edited\n" } });
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request: reopened" }));
    fireEvent.click(cont());
    // Expected: a confirmation dialog appears and no new preview was requested.
    expect(screen.getByText("Discard your workflow edits?")).toBeInTheDocument();
    expect(mutateOf(hooks.preview)).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
    // Expected: the dialog closes and the wizard stays on Configure.
    expect(screen.queryByText("Discard your workflow edits?")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "pull_request: reopened" })).toBeInTheDocument();
    // Revert the setting: the stored preview is current again, and the edited text is still there.
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request: reopened" }));
    fireEvent.click(cont());
    expect(editor()).toHaveValue("name: edited\n");
  });

  it("regenerates and discards the edits on confirm (AC-19)", () => {
    open();
    toPreview();
    const editor = () => within(screen.getByRole("group", { name: "Workflow file contents" })).getByRole("textbox");
    fireEvent.change(editor(), { target: { value: "name: edited\n" } });
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request: reopened" }));
    fireEvent.click(cont());
    fireEvent.click(screen.getByRole("button", { name: "Discard and regenerate" }));
    // Expected: a second preview request was sent and the generated text is back.
    expect(mutateOf(hooks.preview)).toHaveBeenCalledTimes(2);
    expect(editor()).toHaveValue(FILES[5]!.contents);
  });

  it("shows 'The CI runner is not built' with Continue disabled (AC-20)", () => {
    hooks.preview = mutation({
      isError: true,
      error: new ApiError("runner missing", 409, "ci_runner_unavailable"),
    });
    open();
    toPreview();
    // Expected: the dedicated message is shown and Continue is disabled.
    expect(screen.getByText("The CI runner is not built")).toBeInTheDocument();
    expect(cont()).toBeDisabled();
  });

  it("shows another failure with Retry that re-sends the request (AC-21)", () => {
    hooks.preview = mutation({ isError: true, error: new ApiError("500 Internal Server Error", 500) });
    open();
    toPreview();
    const before = mutateOf(hooks.preview).mock.calls.length;
    // Expected: the error text and Retry are shown; Retry sends the request again.
    expect(screen.getByText("500 Internal Server Error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(mutateOf(hooks.preview)).toHaveBeenCalledTimes(before + 1);
  });
});

describe("ExportCiWizard · Install", () => {
  it("offers PR (preselected, recommended) and zip, stating the file count (AC-34)", () => {
    open();
    toInstall();
    // Expected: both cards, the PR one checked, and "6 generated files".
    expect(screen.getByRole("radio", { name: /Open a PR with these files/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Download files as a zip/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("recommended")).toBeInTheDocument();
    expect(screen.getByText("6 generated files")).toBeInTheDocument();
  });

  it("shows the PR link and the three-item checklist after a successful install (AC-43)", () => {
    mutateOf(hooks.exportPr).mockImplementation((_b: unknown, o?: { onSuccess?: (d: unknown) => void }) =>
      o?.onSuccess?.({ pr_url: "https://github.com/acme/payments-api/pull/9", files: FILES, installation: {} }),
    );
    open();
    toInstall();
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // Expected: the request was a PR export, the link points at the PR and three next steps are listed.
    expect(mutateOf(hooks.exportPr)).toHaveBeenCalledWith(
      expect.objectContaining({ repo: "acme/payments-api", action: "open_pr", target: "gha" }),
      expect.any(Object),
    );
    expect(screen.getByRole("link", { name: "Open pull request" })).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/pull/9",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("sends the edited workflow with the export", () => {
    open();
    toPreview();
    fireEvent.change(within(screen.getByRole("group", { name: "Workflow file contents" })).getByRole("textbox"), {
      target: { value: "name: edited\n" },
    });
    fireEvent.click(cont());
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // Expected: the body carries the edited workflow text.
    expect(mutateOf(hooks.exportPr)).toHaveBeenCalledWith(
      expect.objectContaining({ workflow: "name: edited\n" }),
      expect.any(Object),
    );
  });

  it("shows the workflow-scope message with Retry and the zip option (AC-44)", () => {
    hooks.exportPr = mutation({ isError: true, error: new ApiError("scope", 403, "github_workflow_scope") });
    open();
    toInstall();
    const alert = within(screen.getByRole("alert"));
    // Expected: the exact guidance, a Retry button and the zip option.
    expect(alert.getByText(/Your GitHub token can't write workflow files/)).toBeInTheDocument();
    expect(alert.getByRole("button", { name: /Retry/ })).toBeInTheDocument();
    expect(alert.getByRole("button", { name: "Download as a zip instead" })).toBeInTheDocument();
  });

  it("downloads the zip from the workflow-scope error and from the zip card (AC-49)", () => {
    mutateOf(hooks.exportZip).mockImplementation((_b: unknown, o?: { onSuccess?: (d: unknown) => void }) =>
      o?.onSuccess?.(new Blob(["zip"])),
    );
    hooks.exportPr = mutation({ isError: true, error: new ApiError("scope", 403, "github_workflow_scope") });
    open();
    toInstall();
    fireEvent.click(screen.getByRole("button", { name: "Download as a zip instead" }));
    // Expected: the zip endpoint is called with action "files" and the blob is saved.
    expect(mutateOf(hooks.exportZip)).toHaveBeenCalledWith(
      expect.objectContaining({ repo: "acme/payments-api", action: "files" }),
      expect.any(Object),
    );
    expect(hooks.saveBlob).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Downloaded devdigest-ci\.zip/)).toBeInTheDocument();
  });

  it("links to Settings when no GitHub token is configured (AC-45)", () => {
    hooks.exportPr = mutation({ isError: true, error: new ApiError("no token", 400, "github_token_missing") });
    open();
    toInstall();
    // Expected: the message and a link to Settings.
    expect(screen.getByText("Connect a GitHub token in Settings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings/api-keys");
  });

  it("shows the GitHub status and message with Retry for another GitHub error (AC-46)", () => {
    hooks.exportPr = mutation({
      isError: true,
      error: new ApiError("GitHub request failed", 502, "github_error", { status: 403, message: "Resource not accessible" }),
    });
    open();
    toInstall();
    // Expected: status 403, the message and Retry.
    expect(screen.getByText("GitHub returned 403: Resource not accessible")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(mutateOf(hooks.exportPr)).toHaveBeenCalledTimes(1);
  });

  it("disables Install and shows 'Installing…' while the request is in flight (AC-47)", () => {
    hooks.exportPr = mutation({ isPending: true });
    open();
    toInstall();
    // Expected: the button reads "Installing…" and is disabled.
    expect(screen.getByRole("button", { name: "Installing…" })).toBeDisabled();
  });
});

describe("ExportCiWizard · keyboard and focus", () => {
  it("closes on Escape (AC-50)", () => {
    const onClose = vi.fn();
    open({ onClose });
    fireEvent.keyDown(document, { key: "Escape" });
    // Expected: the close callback ran once.
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("walks every step by keyboard: each control is focused in DOM order and activated with Enter or Space (NFR-7)", () => {
    open();
    const dialog = () => screen.getByRole("dialog");
    const tabbables = () =>
      [...dialog().querySelectorAll<HTMLElement>("button, select, input, textarea, a[href], [tabindex]")].filter(
        (el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0,
      );
    // Tab: move focus to `el`, which must be reachable in the dialog's tab order.
    const tab = (el: HTMLElement) => {
      expect(tabbables()).toContain(el);
      el.focus();
      expect(document.activeElement).toBe(el);
    };
    // Enter / Space: the key event, then the browser's default action, which only a
    // native button, link or checkbox-like control has (jsdom does not synthesize it).
    const press = (el: HTMLElement, key: "Enter" | " ") => {
      tab(el);
      expect(["BUTTON", "A"]).toContain(el.tagName);
      const allowed = fireEvent.keyDown(el, { key });
      if (allowed) fireEvent.click(el);
    };
    const next = () => press(cont(), "Enter");

    // Target: the picker takes focus, then Continue by Enter.
    const picker = within(screen.getByRole("group", { name: "Target repository" })).getByRole("combobox");
    tab(picker);
    pick("acme/payments-api");
    next();
    // Expected: Enter on Continue moved to Configure.
    const reopened = screen.getByRole("checkbox", { name: "pull_request: reopened" });
    expect(reopened).toHaveAttribute("aria-checked", "false");
    // Expected: Space on a trigger toggles it.
    press(reopened, " ");
    expect(reopened).toHaveAttribute("aria-checked", "true");
    next();
    // Expected: Preview step is shown and every tabbable control is reachable by focus.
    expect(screen.getByText("FILES TO CREATE")).toBeInTheDocument();
    for (const el of tabbables()) tab(el);
    next();
    // Expected: Install step; Enter on Install sends the export.
    press(screen.getByRole("button", { name: "Install" }), "Enter");
    expect(mutateOf(hooks.exportPr)).toHaveBeenCalledTimes(1);
  });
});

describe("ExportCiWizard · stale preview and regeneration notice", () => {
  it("requests a new preview when the repository changed after one was generated (CR-3)", () => {
    open();
    toPreview();
    expect(mutateOf(hooks.preview)).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    pick("acme/billing-worker");
    fireEvent.click(cont());
    fireEvent.click(cont());
    // Expected: a second preview request, for the new repository.
    expect(mutateOf(hooks.preview)).toHaveBeenCalledTimes(2);
    expect(mutateOf(hooks.preview).mock.calls[1]![0]).toMatchObject({ repo: "acme/billing-worker" });
  });

  it("tells an existing installation's wizard that the workflow is regenerated (CR-8)", () => {
    open({ initial: { repo: "acme/billing-worker", triggers: ["opened"], postAs: "none" } });
    fireEvent.click(cont());
    fireEvent.click(cont());
    // Expected: the Preview step carries the notice.
    expect(screen.getByRole("note")).toHaveTextContent(/regenerated.*Manual edits.*replaced/);
  });

  it("shows no regeneration notice for a first export (CR-8)", () => {
    open();
    toPreview();
    // Expected: no notice on a fresh export.
    expect(screen.queryByRole("note")).toBeNull();
  });
});
