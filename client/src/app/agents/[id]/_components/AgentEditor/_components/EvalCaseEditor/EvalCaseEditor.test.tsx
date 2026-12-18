import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import evalMessages from "../../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";
import type { Finding } from "@devdigest/shared";
import { makeCase, makeResult, makeRun, makeRunRecord } from "@/components/eval/fixtures";

const mocks = vi.hoisted(() => ({
  existing: { data: undefined as unknown, isLoading: false, isError: false },
  create: vi.fn(),
  update: vi.fn(),
  runs: { data: undefined as unknown },
  record: { data: undefined as unknown },
}));

vi.mock("@/lib/hooks/eval", () => ({
  useEvalCase: () => mocks.existing,
  useCreateEvalCase: () => ({ mutateAsync: mocks.create, isPending: false }),
  useUpdateEvalCase: () => ({ mutateAsync: mocks.update, isPending: false }),
  useAgentEvalRuns: () => mocks.runs,
  useEvalRun: () => mocks.record,
}));

import { EvalCaseEditor } from "./EvalCaseEditor";

afterEach(() => {
  cleanup();
  mocks.create.mockReset();
  mocks.update.mockReset();
  mocks.existing.data = undefined;
  mocks.runs.data = undefined;
  mocks.record.data = undefined;
});

const FINDING = { id: "f1" } as Finding;

function setup(caseId: string) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
      <EvalCaseEditor agentId="agent-1" agentName="Security reviewer" caseId={caseId} onClose={onClose} />
    </NextIntlClientProvider>,
  );
  return onClose;
}

const expArea = () => within(screen.getByRole("group", { name: "Expected output" })).getByRole("textbox");
const save = () => screen.getByRole("button", { name: "Save" });

describe("EvalCaseEditor", () => {
  it("shows the stored case with a valid JSON indicator", () => {
    mocks.existing.data = makeCase({ name: "stripe-key-leak", pr_title: "Add Stripe", pr_body: "Wire up." });
    setup("case-1");
    // Expected: the editor is a dialog; the case's name is shown, its JSON is valid.
    expect(within(screen.getByRole("dialog")).getByLabelText("Name")).toHaveValue("stripe-key-leak");
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "PR meta" }));
    // Expected: the PR meta tab shows the PR title and body.
    expect(screen.getByText("Add Stripe")).toBeInTheDocument();
    expect(screen.getByText("Wire up.")).toBeInTheDocument();
  });

  it.each([
    ["not json", "[{"],
    ["an empty list", "[]"],
    ["a reversed range", JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 5, end_line: 2 }])],
  ])("disables Save and shows the error for %s", (_label, text) => {
    mocks.existing.data = makeCase();
    setup("case-1");
    fireEvent.change(expArea(), { target: { value: text } });
    // Expected: the indicator says invalid and Save is disabled.
    expect(screen.getByText("invalid JSON")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("shows the schema path next to the JSON", () => {
    mocks.existing.data = makeCase();
    setup("case-1");
    fireEvent.change(expArea(), {
      target: { value: JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 5, end_line: 2 }]) },
    });
    // Expected: the failing field path is named in the error.
    expect(screen.getByRole("alert")).toHaveTextContent("0.end_line");
  });

  it("saves an edited case and closes", async () => {
    mocks.existing.data = makeCase({ id: "case-1" });
    mocks.update.mockResolvedValue({});
    const onClose = setup("case-1");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "renamed" } });
    fireEvent.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Expected: the update carries the new name and the parsed expectations.
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "case-1", name: "renamed", expectations: expect.any(Array) }),
    );
  });

  it("shows a 422 about the diff next to the diff field", async () => {
    mocks.create.mockRejectedValue(new ApiError("Diff is larger than 500 KB", 422, "validation", { field: "input_diff" }));
    setup("new");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "n" } });
    fireEvent.change(within(screen.getByRole("group", { name: "Diff" })).getByRole("textbox"), {
      target: { value: "diff --git a/a b/a" },
    });
    fireEvent.change(expArea(), {
      target: { value: JSON.stringify([{ kind: "must_find", file: "a", start_line: 1, end_line: 1 }]) },
    });
    fireEvent.click(save());
    const alert = await screen.findByText("Diff is larger than 500 KB");
    // Expected: the message sits in the same field block as the diff textarea.
    expect(alert.parentElement).toContainElement(screen.getByRole("group", { name: "Diff" }));
  });

  it("shows a server error about the expectations next to the JSON", async () => {
    mocks.create.mockRejectedValue(new ApiError('File "x.ts" is not in the diff', 422));
    setup("new");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "n" } });
    fireEvent.change(within(screen.getByRole("group", { name: "Diff" })).getByRole("textbox"), {
      target: { value: "diff --git a/a b/a" },
    });
    fireEvent.change(expArea(), {
      target: { value: JSON.stringify([{ kind: "must_find", file: "x.ts", start_line: 1, end_line: 1 }]) },
    });
    fireEvent.click(save());
    const alert = await screen.findByText('File "x.ts" is not in the diff');
    // Expected: the message sits in the block of the expectations field.
    expect(alert.parentElement).toContainElement(screen.getByRole("group", { name: "Expected output" }));
  });

  it("renders HTML in the PR body and diff as text", () => {
    mocks.existing.data = makeCase({ pr_body: "<img src=x onerror=alert(1)>", input_diff: "+<b>bold</b>" });
    setup("case-1");
    // Expected: the diff line is visible as one text node and no <b> element exists.
    expect(screen.getByText("+<b>bold</b>")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "PR meta" }));
    // Expected: the PR body is visible as text and no <img> element exists.
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows the last run result of the case in the footer", () => {
    mocks.existing.data = makeCase({ id: "case-1" });
    mocks.runs.data = { runs: [makeRun({ id: "run-1" })], trend: [] };
    mocks.record.data = makeRunRecord({ results: [makeResult({ case_id: "case-1", findings: [FINDING] })] });
    setup("case-1");
    // Expected: the footer says the case passed, with expected and got counts.
    expect(screen.getByText("Last run passed")).toBeInTheDocument();
    expect(screen.getByText(/expected 1 finding, got 1/)).toBeInTheDocument();
  });

  it("says a case was never run when the latest run has no result for it", () => {
    mocks.existing.data = makeCase({ id: "case-1" });
    setup("case-1");
    // Expected: no result gives "Never run".
    expect(screen.getByText("Never run")).toBeInTheDocument();
  });

  it("closes from Cancel", () => {
    mocks.existing.data = makeCase();
    const onClose = setup("case-1");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // Expected: Cancel calls onClose.
    expect(onClose).toHaveBeenCalled();
  });
});
