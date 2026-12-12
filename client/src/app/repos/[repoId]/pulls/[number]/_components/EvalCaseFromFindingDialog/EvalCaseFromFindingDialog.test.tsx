import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { ApiError } from "@/lib/api";
import { EvalCaseFromFindingDialog } from "./EvalCaseFromFindingDialog";

const post = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, post: (...a: unknown[]) => post(...a) } };
});

afterEach(() => {
  cleanup();
  post.mockReset();
});

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 14,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: "2026-12-01T00:00:00Z",
  dismissed_at: null,
};
const OWNER = { agentId: "a1", agentName: "Security reviewer" };

function renderDialog(f: FindingRecord, onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <EvalCaseFromFindingDialog f={f} owner={OWNER} onClose={onClose} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return onClose;
}

describe("EvalCaseFromFindingDialog", () => {
  it("prefills the name and shows a must_find kind, file, lines and agent for an accepted finding", () => {
    renderDialog(FINDING);
    // Expected: the name starts as the finding title.
    expect(screen.getByLabelText("Name")).toHaveValue("Hardcoded key");
    // Expected: an accepted finding becomes a must_find expectation.
    expect(screen.getByText("must_find")).toBeInTheDocument();
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    expect(screen.getByText("11-14")).toBeInTheDocument();
    expect(screen.getByText("Security reviewer")).toBeInTheDocument();
  });

  it("shows must_not_flag for a dismissed finding", () => {
    renderDialog({ ...FINDING, accepted_at: null, dismissed_at: "2026-12-01T00:00:00Z" });
    // Expected: a dismissed finding becomes a must_not_flag expectation.
    expect(screen.getByText("must_not_flag")).toBeInTheDocument();
  });

  it("posts the edited name and closes on success", async () => {
    post.mockResolvedValue({});
    const onClose = renderDialog(FINDING);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "stripe-key" } });
    fireEvent.click(screen.getByRole("button", { name: "Save eval case" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Expected: the request goes to the finding's eval-case route with the new name.
    expect(post).toHaveBeenCalledWith("/findings/f1/eval-case", { name: "stripe-key" });
  });

  it("shows the server message when the conversion is rejected", async () => {
    post.mockRejectedValue(new ApiError("This finding's file is not in the stored diff", 422));
    const onClose = renderDialog(FINDING);
    fireEvent.click(screen.getByRole("button", { name: "Save eval case" }));
    // Expected: the server message is shown in the dialog and it stays open.
    expect(await screen.findByRole("alert")).toHaveTextContent("This finding's file is not in the stored diff");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps HTML in a finding title as text", () => {
    renderDialog({ ...FINDING, title: "<img src=x onerror=alert(1)>", file: "<b>a</b>.ts" });
    // Expected: the file name is text, and no element was injected.
    expect(screen.getByText("<b>a</b>.ts")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("renders the dialog in document.body, outside a translucent ancestor", () => {
    const qc = new QueryClient();
    const { container } = render(
      <div style={{ opacity: 0.6 }}>
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
            <EvalCaseFromFindingDialog f={FINDING} owner={OWNER} onClose={vi.fn()} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </div>,
    );
    // Expected: the dialog is portaled, so it is not inside the muted wrapper.
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(screen.getByRole("dialog").closest("[style*='opacity']")).toBeNull();
  });
});
