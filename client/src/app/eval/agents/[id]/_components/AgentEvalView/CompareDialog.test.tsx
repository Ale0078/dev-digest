import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import evalMessages from "../../../../../../../messages/en/eval.json";
import { makeRun } from "@/components/eval/fixtures";
import { CompareDialog } from "./CompareDialog";

afterEach(cleanup);

function cfg(prompt: string) {
  return { ...makeRun().config, system_prompt: prompt };
}

function setup(older = makeRun(), newer = makeRun()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
      <CompareDialog a={newer} b={older} onClose={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

describe("CompareDialog", () => {
  it("shows each metric tile with both values and the newer-minus-older change", () => {
    setup(
      makeRun({ id: "o", started_at: "2026-12-01T10:00:00Z", prompt_version: 1, cost_usd: 0.1, metrics: { recall: 0.7 } }),
      makeRun({ id: "n", started_at: "2026-12-02T10:00:00Z", prompt_version: 2, cost_usd: 0.15, metrics: { recall: 0.8 } }),
    );
    const recall = within(screen.getByRole("group", { name: "Recall" }));
    // Expected: older 70%, newer 80%, change "+10pt" (the arguments were passed newer first).
    expect(recall.getByText("70%")).toBeInTheDocument();
    expect(recall.getByText("80%")).toBeInTheDocument();
    expect(recall.getByText("+10pt")).toBeInTheDocument();
    // Expected: cost rose by $0.0500.
    expect(within(screen.getByRole("group", { name: "Cost" })).getByText("+$0.0500")).toBeInTheDocument();
    // Expected: the title names both prompt versions.
    expect(screen.getByRole("dialog")).toHaveTextContent("v1 → v2");
  });

  it("shows no cost change when a cost is unknown", () => {
    setup(makeRun({ started_at: "2026-12-01T10:00:00Z", cost_usd: null }), makeRun({ started_at: "2026-12-02T10:00:00Z" }));
    const cost = within(screen.getByRole("group", { name: "Cost" }));
    // Expected: the older cost is "—" and no signed change is shown.
    expect(cost.getByText("—")).toBeInTheDocument();
    expect(cost.queryByText(/^[+−]\$/)).toBeNull();
  });

  it("shows each run's model, prompt version and dataset version", () => {
    setup(
      makeRun({ started_at: "2026-12-01T10:00:00Z", model: "m-old", prompt_version: 1, dataset_version: 2 }),
      makeRun({ started_at: "2026-12-02T10:00:00Z", model: "m-new", prompt_version: 4, dataset_version: 9 }),
    );
    // Expected: both values of each row are visible.
    expect(screen.getByText("Model").closest("tr")).toHaveTextContent("m-oldm-new");
    expect(screen.getByText("Prompt version").closest("tr")).toHaveTextContent("v1v4");
    expect(screen.getByText("Dataset version").closest("tr")).toHaveTextContent("v2v9");
  });

  it("shows a line diff of the system prompts with + and − markers", () => {
    setup(
      makeRun({ started_at: "2026-12-01T10:00:00Z", config: cfg("a\nold line") }),
      makeRun({ started_at: "2026-12-02T10:00:00Z", config: cfg("a\nnew line") }),
    );
    // Expected: the removed line is marked "−" and the added one "+".
    expect(screen.getByText("old line").previousElementSibling).toHaveTextContent("−");
    expect(screen.getByText("new line").previousElementSibling).toHaveTextContent("+");
  });

  it("renders HTML in a system prompt as text", () => {
    setup(
      makeRun({ started_at: "2026-12-01T10:00:00Z", config: cfg("x") }),
      makeRun({ started_at: "2026-12-02T10:00:00Z", config: cfg("<img src=x onerror=alert(1)>") }),
    );
    // Expected: the markup is shown literally and no img element exists.
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
