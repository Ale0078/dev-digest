import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { Sidebar } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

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

describe("Sidebar · Eval Dashboard", () => {
  it("shows an Eval Dashboard item in SKILLS LAB linking to /eval", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "pulls" }} />);
    const link = screen.getByRole("link", { name: /Eval Dashboard/ });
    // Expected: the item opens the dashboard page and sits in the SKILLS LAB group.
    expect(link).toHaveAttribute("href", "/eval");
    const group = link.closest("div[style*='margin-bottom']") as HTMLElement;
    expect(within(group).getByText("SKILLS LAB")).toBeInTheDocument();
  });

  it("marks the item active on /eval and not on another page", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "eval" }} />);
    // Expected: the active item is the bold one (font-weight 600).
    const row = (name: RegExp) => screen.getByRole("link", { name }).firstElementChild as HTMLElement;
    expect(row(/Eval Dashboard/)).toHaveStyle({ fontWeight: "600" });
    expect(row(/Pull Requests/)).not.toHaveStyle({ fontWeight: "600" });
  });
});

describe("Sidebar · Multi-Agent Review", () => {
  it("shows a Multi-Agent Review item in GLOBAL linking to /multi-agent", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "pulls" }} />);
    const link = screen.getByRole("link", { name: /Multi-Agent Review/ });
    // Expected: the item opens the recent multi-runs page and sits in its own GLOBAL group.
    expect(link).toHaveAttribute("href", "/multi-agent");
    const group = link.closest("div[style*='margin-bottom']") as HTMLElement;
    expect(within(group).getByText("GLOBAL")).toBeInTheDocument();
  });

  it("marks the item active with activeKey multi-agent and not on another page", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "multi-agent" }} />);
    // Expected: the active item is the bold one (font-weight 600).
    const row = (name: RegExp) => screen.getByRole("link", { name }).firstElementChild as HTMLElement;
    expect(row(/Multi-Agent Review/)).toHaveStyle({ fontWeight: "600" });
    expect(row(/Pull Requests/)).not.toHaveStyle({ fontWeight: "600" });
  });

  it("is the active key on every multi-agent page", () => {
    // Expected: Configure and results addresses both activate the item.
    expect(activeKeyFor("/multi-agent")).toBe("multi-agent");
    expect(activeKeyFor("/multi-agent/abc")).toBe("multi-agent");
    expect(activeKeyFor("/multi-agent/new")).toBe("multi-agent");
  });
});

describe("Sidebar · CI Runs", () => {
  it("shows a CI Runs item in SKILLS LAB linking to /ci-runs", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "pulls" }} />);
    const link = screen.getByRole("link", { name: /CI Runs/ });
    // Expected: the item opens the CI Runs page and sits in the SKILLS LAB group.
    expect(link).toHaveAttribute("href", "/ci-runs");
    const group = link.closest("div[style*='margin-bottom']") as HTMLElement;
    expect(within(group).getByText("SKILLS LAB")).toBeInTheDocument();
  });

  it("marks the item active on /ci-runs and not on another page", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "ci-runs" }} />);
    // Expected: the active item is the bold one (font-weight 600).
    const row = (name: RegExp) => screen.getByRole("link", { name }).firstElementChild as HTMLElement;
    expect(row(/CI Runs/)).toHaveStyle({ fontWeight: "600" });
    expect(row(/Pull Requests/)).not.toHaveStyle({ fontWeight: "600" });
  });
});
