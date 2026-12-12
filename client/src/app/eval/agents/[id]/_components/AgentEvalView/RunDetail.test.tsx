import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Finding } from "@devdigest/shared";
import evalMessages from "../../../../../../../messages/en/eval.json";
import { makeResult, makeRunRecord } from "@/components/eval/fixtures";

const mocks = vi.hoisted(() => ({ q: {} as Record<string, unknown> }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalRun: () => mocks.q }));

import { RunDetail } from "./RunDetail";

afterEach(cleanup);

const FINDING = {
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded key",
  file: "src/a.ts",
  start_line: 3,
  end_line: 4,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
} as unknown as Finding;

function setup(data: unknown) {
  mocks.q = { data, isLoading: false, isError: false };
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
      <RunDetail runId="run-1" onClose={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

describe("RunDetail", () => {
  it("shows per case the expectations as found / missed / hit, the findings and invalid citations", () => {
    setup(
      makeRunRecord({
        results: [
          makeResult({
            expectations: [
              { kind: "must_find", file: "src/a.ts", start_line: 1, end_line: 2, outcome: "missed" },
              { kind: "must_not_flag", file: "src/b.ts", start_line: 5, end_line: 6, outcome: "hit" },
            ],
            findings: [FINDING],
            invalid_citations: [{ finding: { ...FINDING, title: "Ghost" }, reason: "line not in the diff" }],
          }),
        ],
      }),
    );
    // Expected: each expectation carries its outcome as a word.
    expect(screen.getByText(/must_find src\/a.ts:1-2/).closest("li")).toHaveTextContent("missed");
    expect(screen.getByText(/must_not_flag src\/b.ts:5-6/).closest("li")).toHaveTextContent("hit");
    // Expected: the agent's finding and the invalid citation with its reason are listed.
    expect(screen.getByText("Hardcoded key")).toBeInTheDocument();
    expect(screen.getByText("line not in the diff")).toBeInTheDocument();
  });

  it("shows the error message of a failed case", () => {
    setup(makeRunRecord({ results: [makeResult({ status: "error", error: "provider timeout" })] }));
    // Expected: the case error is shown with its text.
    expect(screen.getByText("Error: provider timeout")).toBeInTheDocument();
  });

  it("renders HTML in a finding title as text", () => {
    setup(makeRunRecord({ results: [makeResult({ findings: [{ ...FINDING, title: "<img src=x onerror=alert(1)>" }] })] }));
    // Expected: literal text, no element.
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows recall, precision, grounding, invalid-citation and unlabeled-finding counts of the run", () => {
    setup(
      makeRunRecord({
        metrics: { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, invalid_citations: 2, unlabeled_findings: 5, cases_passed: 3, cases_total: 4, cases_scored: 4 },
      }),
    );
    // Expected: the summary line carries every figure as text.
    expect(
      screen.getByText("80% recall · 90% precision · 100% grounding · 2 invalid citations · 5 unlabeled findings"),
    ).toBeInTheDocument();
  });
});
