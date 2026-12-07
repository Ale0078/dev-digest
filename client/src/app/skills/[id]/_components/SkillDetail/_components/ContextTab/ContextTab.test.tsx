import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { ContextFileList, SkillContext } from "@devdigest/shared";
import { makeFile, renderWithIntl } from "@/test/context-fixtures";
import { makeSkill } from "@/test/skills-fixtures";

const state = {
  files: { data: undefined as ContextFileList | undefined, isLoading: false, isError: false },
  saved: { data: undefined as SkillContext | undefined, isLoading: false, isError: false },
};
const mutate = vi.fn();

vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "r1" }) }));
vi.mock("@/lib/hooks/core", () => ({ useContextFiles: () => ({ ...state.files, refetch: vi.fn() }) }));
vi.mock("@/lib/hooks/context", () => ({
  useSkillContext: () => ({ ...state.saved, refetch: vi.fn() }),
  useSetSkillContext: () => ({ isPending: false, isError: false, error: null, mutate }),
  useContextFile: () => ({ isLoading: false, isError: false, data: undefined, refetch: vi.fn() }),
}));

import { ContextTab } from "./ContextTab";

beforeEach(() => {
  state.files = {
    data: {
      files: [makeFile("a.md", { tokens: 120 }), makeFile("b.md", { tokens: 197 })],
      roots: ["**/*.md"],
      truncated: false,
      scanned_at: "2026-12-05T10:00:00.000Z",
    },
    isLoading: false,
    isError: false,
  };
  state.saved = { data: { paths: ["b.md"] }, isLoading: false, isError: false };
  mutate.mockReset();
});
afterEach(cleanup);

describe("skill ContextTab", () => {
  it("shows the heading, attached count, estimate, notice and serialization", () => {
    renderWithIntl(<ContextTab skill={makeSkill()} />);
    expect(screen.getByRole("heading", { name: "Project context to use" })).toBeInTheDocument();
    expect(screen.getByText("1 attached")).toBeInTheDocument();
    expect(screen.getByText("≈ 197 tokens")).toBeInTheDocument();
    expect(screen.getByText("Every agent using this skill inherits these documents.")).toBeInTheDocument();
    expect(screen.getByTestId("context-serialized").textContent).toBe("## Project context\n- b.md");
  });

  it("updates the serialization and estimate as documents are checked, and saves in order", () => {
    renderWithIntl(<ContextTab skill={makeSkill()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach a.md" }));
    expect(screen.getByTestId("context-serialized").textContent).toBe("## Project context\n- b.md\n- a.md");
    expect(screen.getByText("≈ 317 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save context" }));
    expect(mutate.mock.calls[0]?.[0]).toEqual({ skillId: "sk1", paths: ["b.md", "a.md"] });
  });
});
