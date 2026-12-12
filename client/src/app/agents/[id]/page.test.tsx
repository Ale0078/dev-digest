import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import agentsMessages from "../../../../messages/en/agents.json";
import evalMessages from "../../../../messages/en/eval.json";
import context from "../../../../messages/en/context.json";
import { ToastProvider } from "../../../lib/toast";

const nav = vi.hoisted(() => ({ query: "tab=evals" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ag1" }),
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("../../../components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("../_components/AgentCardWithSkills", () => ({ AgentCardWithSkills: () => null }));

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

vi.mock("../../../lib/hooks/agents", () => ({
  useAgents: () => ({ data: [AGENT] }),
  useAgent: () => ({ data: AGENT, isLoading: false, isError: false, refetch: vi.fn() }),
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [] }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useAgentEvalCases: () => ({ data: { dataset_version: 0, cases: [] }, isLoading: false, isError: false }),
  useAgentEvalRuns: () => ({ data: { runs: [], trend: [] } }),
  useEvalRun: () => ({ data: undefined }),
  useConfirmEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
  useStartEvalRun: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useEvalCase: () => ({ data: undefined, isLoading: false, isError: false }),
  useCreateEvalCase: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateEvalCase: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import AgentEditorPage from "./page";

afterEach(cleanup);

function renderPage() {
  render(
    <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages, eval: evalMessages, context }}>
      <ToastProvider>
        <AgentEditorPage />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("agent editor page", () => {
  it("opens the Evals tab from ?tab=evals instead of Config", () => {
    nav.query = "tab=evals";
    renderPage();
    // Expected: the Evals tab content is shown and the Config form is not.
    expect(screen.getByText("Eval cases")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).toBeNull();
  });

  it("shows the case editor when ?case=new is present", () => {
    nav.query = "tab=evals&case=new";
    renderPage();
    // Expected: ?case=new opens the new-case form in a dialog, over the Evals tab.
    expect(within(screen.getByRole("dialog")).getByText("New eval case")).toBeInTheDocument();
    expect(screen.getByText("Eval cases")).toBeInTheDocument();
  });

  it("falls back to Config for an unknown tab", () => {
    nav.query = "tab=nope";
    renderPage();
    // Expected: an unknown tab shows Config.
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });
});
