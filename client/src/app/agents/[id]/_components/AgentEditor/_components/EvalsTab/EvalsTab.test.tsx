import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, Finding } from "@devdigest/shared";
import evalMessages from "../../../../../../../../messages/en/eval.json";
import { makeCase, makeResult, makeRun, makeRunRecord } from "@/components/eval/fixtures";

const mocks = vi.hoisted(() => ({
  cases: { data: undefined as unknown, isLoading: false, isError: false },
  runs: { data: undefined as unknown },
  record: { data: undefined as unknown },
  confirm: vi.fn(),
  del: vi.fn(),
}));

vi.mock("@/lib/hooks/eval", () => ({
  useAgentEvalCases: () => mocks.cases,
  useAgentEvalRuns: () => mocks.runs,
  useEvalRun: () => mocks.record,
  useConfirmEvalCase: () => ({ mutate: mocks.confirm, isPending: false }),
  useDeleteEvalCase: () => ({ mutate: mocks.del, isPending: false }),
  useStartEvalRun: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { EvalsTab } from "./EvalsTab";

afterEach(() => {
  cleanup();
  mocks.record.data = undefined;
  mocks.confirm.mockReset();
  mocks.del.mockReset();
});

const FINDING = { id: "f1" } as Finding;
const AGENT = { id: "agent-1", name: "Security reviewer" } as Agent;

function setup(list: ReturnType<typeof makeCase>[], results: string[] = [], runs = [makeRun()]) {
  mocks.cases.data = {
    dataset_version: 3,
    cases: list.map((c, i) => ({ ...c, last_result: results[i] ?? "never_run" })),
  };
  mocks.runs.data = { runs, trend: [] };
  const onOpenCase = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
      <EvalsTab agent={AGENT} onOpenCase={onOpenCase} />
    </NextIntlClientProvider>,
  );
  return onOpenCase;
}

describe("EvalsTab", () => {
  it("shows an empty state that says where cases come from", () => {
    setup([]);
    // Expected: no cases shows the empty state text and the New eval case action.
    expect(screen.getByText(/accepted or dismissed findings, or from/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New eval case/ })).toBeInTheDocument();
  });

  it("lists four cases with their four last results as text", () => {
    setup(
      [
        makeCase({ id: "a", name: "case-a" }),
        makeCase({ id: "b", name: "case-b" }),
        makeCase({ id: "c", name: "case-c" }),
        makeCase({ id: "d", name: "case-d" }),
      ],
      ["passed", "failed", "error", "never_run"],
    );
    // Expected: each row carries its result as a word.
    for (const [name, word] of [
      ["case-a", "passed"],
      ["case-b", "failed"],
      ["case-c", "error"],
      ["case-d", "never run"],
    ] as const) {
      const row = screen.getByText(name).parentElement as HTMLElement;
      expect(within(row).getByText(word)).toBeInTheDocument();
    }
  });

  it("shows the metrics of the latest done run with the cases passed card", () => {
    setup([makeCase()], ["passed"], [makeRun({ metrics: { recall: 0.75, precision: null } })]);
    // Expected: recall 75%, an undefined precision as "—", and the "Cases passed" card with 3/4.
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Cases passed")).toBeInTheDocument();
    expect(screen.getByText("3/4")).toBeInTheDocument();
  });

  it("shows the signed change from the previous done run", () => {
    setup(
      [makeCase()],
      ["passed"],
      [
        makeRun({ id: "r2", started_at: "2026-12-02T10:00:00.000Z", metrics: { recall: 0.82 } }),
        makeRun({ id: "r1", started_at: "2026-12-01T10:00:00.000Z", metrics: { recall: 0.78 } }),
      ],
    );
    // Expected: recall rose 4 points, shown as "+4pt".
    expect(screen.getByTitle("+4pt vs previous run")).toHaveTextContent("+4pt");
  });

  it("shows how many cases pass and the expected-vs-got line of each case", () => {
    mocks.record.data = makeRunRecord({
      results: [makeResult({ case_id: "a", status: "passed", findings: [FINDING] }), makeResult({ case_id: "b", status: "failed", expectations: [] })],
    });
    setup(
      [makeCase({ id: "a", name: "case-a" }), makeCase({ id: "b", name: "case-b" })],
      ["passed", "failed"],
    );
    // Expected: one of two cases passes.
    expect(screen.getByText("1 / 2 passing")).toBeInTheDocument();
    // Expected: case-a expected one finding and got one; case-b expected none.
    expect(screen.getByText("case-a").parentElement).toHaveTextContent("expected 1 finding, got 1");
    expect(screen.getByText("case-b").parentElement).toHaveTextContent("expected 0 findings, got 0");
  });

  it("marks a draft and confirms it", () => {
    setup([makeCase({ id: "d1", name: "draft-case", status: "draft" })]);
    // Expected: the draft status is a word, and Confirm confirms that case.
    expect(screen.getByText("draft")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirm/ }));
    expect(mocks.confirm).toHaveBeenCalledWith("d1", expect.anything());
  });

  it("asks before deleting and deletes only after confirmation", () => {
    setup([makeCase({ id: "x1", name: "to-delete" })]);
    fireEvent.click(screen.getByRole("button", { name: /^Delete / }));
    // Expected: nothing is deleted before the dialog is confirmed.
    expect(mocks.del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete case" }));
    expect(mocks.del).toHaveBeenCalledWith("x1", expect.anything());
  });

  it("opens the case editor from Edit and New eval case", () => {
    const onOpen = setup([makeCase({ id: "e1" })]);
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    // Expected: Edit opens that case.
    expect(onOpen).toHaveBeenCalledWith("e1");
    fireEvent.click(screen.getByRole("button", { name: /New eval case/ }));
    // Expected: New eval case opens the "new" editor.
    expect(onOpen).toHaveBeenCalledWith("new");
  });

  it("shows the server error message when a delete is rejected", () => {
    mocks.del.mockImplementation((_id: string, opts: { onError: (e: Error) => void }) =>
      opts.onError(new Error("case is locked")),
    );
    setup([makeCase({ id: "a", name: "case-a" })]);
    fireEvent.click(screen.getByRole("button", { name: /^Delete / }));
    fireEvent.click(screen.getByRole("button", { name: "Delete case" }));
    // Expected: the rejection message is shown inside the delete dialog.
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("case is locked");
  });
});
