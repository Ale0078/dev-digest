import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { ContextFileList } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { makeFile, renderWithIntl } from "@/test/context-fixtures";

const state = {
  list: { data: undefined as ContextFileList | undefined, isLoading: false, isError: false, isFetching: false, error: null as Error | null },
};
const refetch = vi.fn();

vi.mock("@/lib/hooks/core", () => ({ useContextFiles: () => ({ ...state.list, refetch }) }));
vi.mock("@/lib/hooks/context", () => ({
  useContextFile: (_repo: string, path: string | null) => ({
    isLoading: false,
    isError: false,
    data: path ? { path, tokens: 77, content: "## Hello rules\n\n<script>x</script>" } : undefined,
    refetch: vi.fn(),
  }),
}));

import { ContextView } from "./ContextView";

const LIST: ContextFileList = {
  files: [
    makeFile("specs/auth.md", { tokens: 120, used_by: 2 }),
    makeFile("docs/guide.md", { type: "docs", tokens: 180, used_by: 1 }),
    makeFile("docs/Readme.md", { type: "docs", tokens: 50, used_by: 0 }),
  ],
  roots: ["**/{specs,docs,insights}/**/*.md"],
  truncated: false,
  scanned_at: "2026-12-05T10:00:00.000Z",
};

beforeEach(() => {
  state.list = { data: LIST, isLoading: false, isError: false, isFetching: false, error: null };
  refetch.mockReset();
});
afterEach(cleanup);

describe("ContextView", () => {
  it("lists documents grouped by folder with type and tokens, roots read-only, and the footer", () => {
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByRole("heading", { name: "Project Context" })).toBeInTheDocument();
    const docs = screen.getByRole("region", { name: "docs" });
    expect(within(docs).getByText("guide.md")).toBeInTheDocument();
    expect(within(docs).getByText("180 tok")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "specs" })).toBeInTheDocument();
    expect(screen.getByText("**/{specs,docs,insights}/**/*.md")).toBeInTheDocument();
    expect(screen.getByText(/Indexed: 3 files · 350 tokens total · last /)).toBeInTheDocument();
  });

  it("filters by path ignoring case", () => {
    renderWithIntl(<ContextView repoId="r1" />);
    fireEvent.change(screen.getByLabelText("Search documents…"), { target: { value: "GUIDE" } });
    expect(screen.getByText("guide.md")).toBeInTheDocument();
    expect(screen.queryByText("auth.md")).not.toBeInTheDocument();
  });

  it("previews the selected document as Markdown with 'Used by N agents'", () => {
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByText("Select a document to preview it.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("auth.md"));
    expect(screen.getByRole("heading", { name: "Hello rules" })).toBeInTheDocument();
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
    expect(screen.getByText("77 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByText("guide.md"));
    expect(screen.getByText("Used by 1 agent")).toBeInTheDocument();
  });

  it("Refresh requests a new list", () => {
    renderWithIntl(<ContextView repoId="r1" />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows the not-cloned empty state on a 409", () => {
    state.list = { data: undefined, isLoading: false, isError: true, isFetching: false, error: new ApiError("not cloned", 409, "REPO_NOT_CLONED") };
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByText("Repository not cloned yet")).toBeInTheDocument();
  });

  it("shows the empty state naming the search roots when nothing matches", () => {
    state.list = { data: { ...LIST, files: [] }, isLoading: false, isError: false, isFetching: false, error: null };
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByText("No documents found")).toBeInTheDocument();
    expect(screen.getByText(/No Markdown document matches the search roots: \*\*\/\{specs,docs,insights\}\/\*\*\/\*\.md/)).toBeInTheDocument();
  });

  it("shows 'Couldn't load specs' with Retry on a load failure", () => {
    state.list = { data: undefined, isLoading: false, isError: true, isFetching: false, error: new ApiError("boom", 500) };
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByText("Couldn’t load specs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("shows a notice when the list is truncated", () => {
    state.list = { data: { ...LIST, truncated: true }, isLoading: false, isError: false, isFetching: false, error: null };
    renderWithIntl(<ContextView repoId="r1" />);
    expect(screen.getByText("Only the first 2,000 documents are listed.")).toBeInTheDocument();
  });
});
