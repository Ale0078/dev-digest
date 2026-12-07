import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const BASE: RunTrace = {
  config: { agent: "TQR", version: "1", provider: "openai", model: "gpt-4.1", pr: 7, source: "local" },
  stats: { duration_ms: 1000, tokens_in: 1000, tokens_out: 100, cost_usd: null, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: { system: "sys", skills: "## Skills\n### a\nd\n\nb", user: "diff" },
  tool_calls: [{ tool: "review", args: "all", ms: 10 }],
  raw_output: "{}",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function renderTrace(trace: RunTrace) {
  render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <TraceBody trace={trace} findings={[]} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByText("Prompt assembly"));
}

describe("TraceBody · Skills block meta", () => {
  it("shows +K tok and the injected skills with versions", () => {
    renderTrace({
      ...BASE,
      config: { ...BASE.config, skills: [{ id: "s1", name: "branch-coverage-gate", version: 2 }, { id: "s2", name: "mocking-smells", version: 1 }] },
      prompt_assembly: { ...BASE.prompt_assembly, skills_tokens: 1234 },
    });
    const meta = screen.getByTestId("skills-meta");
    expect(within(meta).getByText("+1,234 tok")).toBeInTheDocument();
    expect(within(meta).getByText("branch-coverage-gate v2")).toBeInTheDocument();
    expect(within(meta).getByText("mocking-smells v1")).toBeInTheDocument();
    expect(within(meta).queryByText(/chunks/)).not.toBeInTheDocument();
  });

  it("shows × N chunks in map-reduce (more than one tool call)", () => {
    renderTrace({
      ...BASE,
      prompt_assembly: { ...BASE.prompt_assembly, skills_tokens: 300 },
      tool_calls: [
        { tool: "review_file", args: "a.ts", ms: 1 },
        { tool: "review_file", args: "b.ts", ms: 1 },
        { tool: "review_file", args: "c.ts", ms: 1 },
      ],
    });
    expect(screen.getByText("× 3 chunks")).toBeInTheDocument();
  });

  it("renders a pre-M2 trace without the new fields", () => {
    renderTrace(BASE);
    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.queryByTestId("skills-meta")).not.toBeInTheDocument();
  });
});

describe("TraceBody · Project context", () => {
  it("lists each injected document with its tokens, and '—' for a trace without counts", () => {
    renderTrace({ ...BASE, specs_read: ["specs/a.md", "docs/b.md"], specs_tokens: [{ path: "specs/a.md", tokens: 120 }] });
    expect(screen.getByText("specs/a.md").parentElement).toHaveTextContent("120 tok");
    expect(screen.getByText("docs/b.md").parentElement).toHaveTextContent("—");
  });

  it("renders an old trace (no specs_tokens / specs_skipped) with '—' per document and no skipped row", () => {
    renderTrace({ ...BASE, specs_read: ["specs/old.md"] });
    expect(screen.getByText("specs/old.md").parentElement).toHaveTextContent("—");
    expect(screen.queryByText("Specs skipped")).not.toBeInTheDocument();
  });

  it("shows skipped documents with their reason", () => {
    renderTrace({
      ...BASE,
      specs_skipped: [
        { path: "specs/gone.md", reason: "missing" },
        { path: "docs/big.md", reason: "over_limit" },
      ],
    });
    expect(screen.getByText("Specs skipped")).toBeInTheDocument();
    expect(screen.getByText("specs/gone.md").parentElement).toHaveTextContent("missing");
    expect(screen.getByText("docs/big.md").parentElement).toHaveTextContent("over the token limit");
  });

  it("labels the block, shows its token meta and copies the full text", () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderTrace({ ...BASE, prompt_assembly: { ...BASE.prompt_assembly, specs: "## Project context\n<untrusted/>", specs_tokens: 321 } });
    expect(screen.getByText("Project context — attached specs (untrusted)")).toBeInTheDocument();
    expect(screen.getByText("+321 tok")).toBeInTheDocument();
    const head = screen.getByText("Project context — attached specs (untrusted)").parentElement!;
    fireEvent.click(within(head).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("## Project context\n<untrusted/>");
  });
});
