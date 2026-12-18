import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import context from "../../../../../../messages/en/context.json";
import ci from "../../../../../../messages/en/ci.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

vi.mock("../../../../../lib/hooks/ci", () => ({
  useAgentCi: () => ({
    data: { installations: [], taken_repos: [], runs: { items: [], page: 1, page_size: 20, has_next: false, last_synced_at: null } },
    isLoading: false,
    isError: false,
  }),
  useRefreshCi: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useCiPreview: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useExportCi: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useExportCiZip: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
}));
vi.mock("../../../../../lib/hooks/core", () => ({ useRepos: () => ({ data: [], isLoading: false }) }));

import { AgentEditor } from "./AgentEditor";

afterEach(cleanup);

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages, context, ci }}>
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("lists a CI tab and renders the CI deployment when it is active", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="ci" onTab={() => {}} />);
    // Expected: the tab bar has a CI tab and its body is the CI deployment, not the Config form.
    expect(screen.getByText("CI")).toBeInTheDocument();
    expect(screen.getByText("CI deployment")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).toBeNull();
  });
});
