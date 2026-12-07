import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithIntl } from "../../../test/context-fixtures";

const state = { isLoading: false, isError: false, data: undefined as undefined | { path: string; tokens: number; content: string } };
const refetch = vi.fn();
vi.mock("@/lib/hooks/context", () => ({ useContextFile: () => ({ ...state, refetch }) }));

import { DocPreviewDrawer } from "./DocPreviewDrawer";

afterEach(() => {
  cleanup();
  state.isLoading = false;
  state.isError = false;
  state.data = undefined;
});

describe("DocPreviewDrawer", () => {
  it("shows the path, token count and rendered Markdown", () => {
    state.data = { path: "specs/a.md", tokens: 12, content: "## Rule\n\n- one" };
    renderWithIntl(<DocPreviewDrawer repoId="r1" path="specs/a.md" onClose={() => {}} />);
    expect(screen.getByText("specs/a.md")).toBeInTheDocument();
    expect(screen.getByText("12 tokens")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rule" })).toBeInTheDocument();
  });

  it("shows an error with Retry when the document cannot be loaded", () => {
    state.isError = true;
    renderWithIntl(<DocPreviewDrawer repoId="r1" path="specs/a.md" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });
});
