import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { Agent, AgentContext, ContextFileList } from "@devdigest/shared";
import { makeFile, renderWithIntl } from "@/test/context-fixtures";

const state = {
  repoId: "r1" as string | null,
  files: { data: undefined as ContextFileList | undefined, isLoading: false, isError: false },
  saved: { data: undefined as AgentContext | undefined, isLoading: false, isError: false },
  save: { isPending: false, isError: false, error: null as Error | null },
};
const mutate = vi.fn();

vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: state.repoId }) }));
vi.mock("@/lib/hooks/core", () => ({ useContextFiles: () => ({ ...state.files, refetch: vi.fn() }) }));
vi.mock("@/lib/hooks/context", () => ({
  useAgentContext: () => ({ ...state.saved, refetch: vi.fn() }),
  useSetAgentContext: () => ({ ...state.save, mutate }),
  useContextFile: () => ({ isLoading: false, isError: false, data: undefined, refetch: vi.fn() }),
}));

import { ContextTab } from "./ContextTab";

const AGENT = { id: "ag1", strategy: "single-pass" } as Agent;
const FILES: ContextFileList = {
  files: [makeFile("a.md", { tokens: 120 }), makeFile("b.md", { tokens: 197 }), makeFile("c.md", { tokens: 5 })],
  roots: ["**/*.md"],
  truncated: false,
  scanned_at: "2026-12-05T10:00:00.000Z",
};

function paths(): string[] {
  return screen.getAllByTestId(/^context-row-/).map((el) => el.getAttribute("data-testid")!.replace("context-row-", ""));
}

beforeEach(() => {
  state.repoId = "r1";
  state.files = { data: FILES, isLoading: false, isError: false };
  state.saved = { data: { paths: ["b.md", "a.md"], inherited: [] }, isLoading: false, isError: false };
  state.save = { isPending: false, isError: false, error: null };
  mutate.mockReset();
});
afterEach(cleanup);

describe("agent ContextTab", () => {
  it("lists attached documents first in saved order, then the rest by path; header counts", () => {
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(paths()).toEqual(["b.md", "a.md", "c.md"]);
    expect(screen.getByText("2 of 3 attached")).toBeInTheDocument();
  });

  it("estimates tokens over checked + inherited documents, each path once", () => {
    state.saved = {
      data: { paths: ["a.md", "b.md"], inherited: [{ path: "a.md", skill_id: "s1", skill_name: "rules" }] },
      isLoading: false,
      isError: false,
    };
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(screen.getByText("≈ 317 tokens")).toBeInTheDocument();
  });

  it("shows the per-chunk note only for map-reduce and auto, plus the untrusted notice", () => {
    const { rerender } = renderWithIntl(<ContextTab agent={AGENT} />);
    expect(screen.queryByText(/sent once per chunk/)).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("untrusted “## Project context” block");
    expect(screen.getByRole("note")).toHaveTextContent("sent to this agent’s LLM provider");
    rerender(<ContextTab agent={{ ...AGENT, strategy: "map-reduce" }} />);
    expect(screen.getByText(/sent once per chunk \(map-reduce strategy\)/)).toBeInTheDocument();
    rerender(<ContextTab agent={{ ...AGENT, strategy: "auto" }} />);
    expect(screen.getByText(/sent once per chunk \(auto strategy\)/)).toBeInTheDocument();
  });

  it("shows inherited documents read-only, labelled with the skill", () => {
    state.saved = { data: { paths: [], inherited: [{ path: "c.md", skill_id: "s1", skill_name: "house-rules" }] }, isLoading: false, isError: false };
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(screen.getByText("via house-rules")).toBeInTheDocument();
  });

  it("warns which documents will be dropped when the estimate exceeds 24,000 tokens", () => {
    state.files = {
      data: { ...FILES, files: ["1", "2", "3", "4"].map((n) => makeFile(`${n}.md`, { tokens: 8000 })) },
      isLoading: false,
      isError: false,
    };
    state.saved = { data: { paths: ["1.md", "2.md", "3.md", "4.md"], inherited: [] }, isLoading: false, isError: false };
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(screen.getByRole("alert")).toHaveTextContent("these documents will be dropped at run time: 4.md");
  });

  it("saves the checked paths in the shown order", () => {
    renderWithIntl(<ContextTab agent={AGENT} />);
    const save = screen.getByRole("button", { name: "Save context" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move b.md down" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach c.md" }));
    fireEvent.click(save);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]?.[0]).toEqual({ agentId: "ag1", paths: ["a.md", "b.md", "c.md"] });
  });

  it("keeps the unsaved selection and offers Retry when saving fails", () => {
    state.save = { isPending: false, isError: true, error: new Error("server said no") };
    renderWithIntl(<ContextTab agent={AGENT} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach c.md" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t save: server said no");
    expect(screen.getByRole("checkbox", { name: "Attach c.md" })).toBeChecked();
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]?.[0].paths).toEqual(["b.md", "a.md", "c.md"]);
  });

  it("without an active repo shows only the saved paths and a hint", () => {
    state.repoId = null;
    state.files = { data: undefined, isLoading: false, isError: false };
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(paths()).toEqual(["b.md", "a.md"]);
    expect(screen.getByText("Select a repository to browse documents.")).toBeInTheDocument();
    expect(screen.queryByText("missing")).not.toBeInTheDocument();
  });

  it("marks an attached path that is not in the repo as missing with Remove", () => {
    state.saved = { data: { paths: ["gone.md"], inherited: [] }, isLoading: false, isError: false };
    renderWithIntl(<ContextTab agent={AGENT} />);
    expect(screen.getByText("missing")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove gone.md" }));
    expect(screen.queryByTestId("context-row-gone.md")).not.toBeInTheDocument();
  });
});
