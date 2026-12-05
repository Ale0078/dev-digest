import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { SpecFile } from "@devdigest/shared";
import { makeFile, renderWithIntl } from "../../../test/context-fixtures";
import { buildSelection } from "@/lib/project-context";

vi.mock("@/lib/hooks/context", () => ({
  useContextFile: (_repo: string, path: string) => ({
    isLoading: false,
    isError: false,
    data: { path, tokens: 321, content: "# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>" },
    refetch: vi.fn(),
  }),
}));

import { ContextAttachList } from "./ContextAttachList";

afterEach(cleanup);

const FILES: SpecFile[] = [
  makeFile("specs/a.md"),
  makeFile("docs/b.md", { type: "docs", tokens: 9500 }),
  makeFile("docs/bad.md", { type: "docs", tokens: null, readable: false }),
];

function setup(attached: string[] = ["specs/a.md"], repoId: string | null = "r1") {
  const h = { onToggle: vi.fn(), onMove: vi.fn(), onStep: vi.fn(), onRemove: vi.fn() };
  const rows = buildSelection(repoId ? FILES : [], attached);
  renderWithIntl(<ContextAttachList rows={rows} files={repoId ? FILES : []} repoId={repoId} {...h} />);
  return h;
}

describe("ContextAttachList", () => {
  it("renders handle, checkbox, name, folder, type badge and Preview per row", () => {
    setup();
    const row = screen.getByTestId("context-row-specs/a.md");
    expect(within(row).getByTestId("context-drag-specs/a.md")).toBeInTheDocument();
    expect(within(row).getByRole("checkbox", { name: "Attach specs/a.md" })).toBeChecked();
    expect(within(row).getByText("a.md")).toBeInTheDocument();
    expect(within(row).getAllByText("specs")).toHaveLength(2); // folder + type badge
    expect(within(row).getByRole("button", { name: "Preview specs/a.md" })).toBeInTheDocument();
  });

  it("disables the checkbox of a not-readable document and shows its badge", () => {
    setup();
    const row = screen.getByTestId("context-row-docs/bad.md");
    expect(within(row).getByText("not readable")).toBeInTheDocument();
    expect(within(row).getByRole("checkbox")).toBeDisabled();
  });

  it("badges a document over 8,000 tokens as truncated", () => {
    setup();
    expect(within(screen.getByTestId("context-row-docs/b.md")).getByText("Truncated to 8,000 tokens")).toBeInTheDocument();
    expect(within(screen.getByTestId("context-row-specs/a.md")).queryByText(/Truncated/)).not.toBeInTheDocument();
  });

  it("shows a missing badge with Remove for an attached path that is not listed", () => {
    const h = setup(["gone.md"]);
    const row = screen.getByTestId("context-row-gone.md");
    expect(within(row).getByText("missing")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Remove gone.md" }));
    expect(h.onRemove).toHaveBeenCalledWith("gone.md");
  });

  it("filters rows by path, ignoring case", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Filter documents…"), { target: { value: "DOCS/B" } });
    expect(screen.getByTestId("context-row-docs/b.md")).toBeInTheDocument();
    expect(screen.queryByTestId("context-row-specs/a.md")).not.toBeInTheDocument();
  });

  it("moves a row with the keyboard-operable Move buttons", () => {
    const h = setup();
    const down = screen.getByRole("button", { name: "Move a.md down" });
    down.focus();
    fireEvent.keyDown(down, { key: "Enter" });
    fireEvent.click(down);
    expect(h.onStep).toHaveBeenCalledWith("specs/a.md", 1);
    fireEvent.click(screen.getByRole("button", { name: "Move b.md up" }));
    expect(h.onStep).toHaveBeenCalledWith("docs/b.md", -1);
  });

  it("reorders on drag from the handle to another row", () => {
    const h = setup();
    fireEvent.dragStart(screen.getByTestId("context-drag-docs/b.md"));
    fireEvent.drop(screen.getByTestId("context-row-specs/a.md"));
    expect(h.onMove).toHaveBeenCalledWith("docs/b.md", "specs/a.md");
  });

  it("toggles attachment from the checkbox", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach docs/b.md" }));
    expect(h.onToggle).toHaveBeenCalledWith("docs/b.md");
  });

  it("without an active repo shows only saved paths with a hint, no missing badge", () => {
    setup(["specs/a.md"], null);
    expect(screen.getByText("Select a repository to browse documents.")).toBeInTheDocument();
    const row = screen.getByTestId("context-row-specs/a.md");
    expect(within(row).queryByText("missing")).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Preview/ })).not.toBeInTheDocument();
  });

  it("opens the preview drawer with the token count; HTML renders as text", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Preview specs/a.md" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("321 tokens")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Title" })).toBeInTheDocument();
    expect(dialog.querySelector("script")).toBeNull();
    expect(dialog.querySelector("img")).toBeNull();
    expect(dialog.textContent).toContain("<script>alert(1)</script>");
  });
});
