import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { Sidebar } from "@devdigest/ui";

afterEach(cleanup);

describe("Sidebar · Project Context", () => {
  it("shows a Project Context item in WORKSPACE linking to the active repo's context page", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "context" }} />);
    const link = screen.getByRole("link", { name: /Project Context/ });
    expect(link).toHaveAttribute("href", "/repos/r1/context");
    // sits in the WORKSPACE group, after Pull Requests
    const group = link.closest("div[style*='margin-bottom']") as HTMLElement;
    expect(within(group).getByText("WORKSPACE")).toBeInTheDocument();
    expect(within(group).getByRole("link", { name: /Pull Requests/ })).toBeInTheDocument();
  });
});
