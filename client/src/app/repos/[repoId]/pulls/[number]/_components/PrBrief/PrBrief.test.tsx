import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrBriefRecord, PrIntentRecord, ReviewRecord, BriefInput } from "@devdigest/shared";
import brief from "../../../../../../../../messages/en/brief.json";
import intent from "../../../../../../../../messages/en/intent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { ApiError } from "@/lib/api";

const mutate = vi.fn();
const refetch = vi.fn();
const state: {
  brief: { data?: { brief: PrBriefRecord | null }; isLoading: boolean; isError: boolean };
  generate: { isPending: boolean; error: Error | null };
  reviews: ReviewRecord[] | undefined;
  settings: unknown;
} = {
  brief: { isLoading: false, isError: false },
  generate: { isPending: false, error: null },
  reviews: [],
  settings: undefined,
};

vi.mock("@/lib/hooks/brief", () => ({
  usePrBrief: () => ({ ...state.brief, refetch }),
  useGenerateBrief: () => ({ ...state.generate, mutate }),
}));
vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => ({ data: { intent: INTENT }, isLoading: false, isError: false, refetch: vi.fn() }),
  useDetectIntent: () => ({ isPending: false, mutate: vi.fn(), error: null }),
}));
vi.mock("@/lib/hooks/reviews", () => ({ usePrReviews: () => ({ data: state.reviews }) }));
vi.mock("@/lib/hooks/core", () => ({ useSettings: () => ({ data: state.settings }) }));

import { PrBrief } from "./PrBrief";

const INTENT = {
  summary: "Add rate limiting to public endpoints.",
  in_scope: ["Middleware"],
  out_of_scope: ["Auth"],
  risk_areas: ["intent-risk-chip"],
  confidence: "high",
  missing_context: [],
  sources: [],
  stale: false,
  head_sha: "abc1234def",
  model: "m",
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0.001,
} as unknown as PrIntentRecord;

const input = (kind: BriefInput["kind"], status: BriefInput["status"], reason: string | null = null, ref = ""): BriefInput => ({
  kind,
  ref,
  status,
  reason,
  tokens: 10,
});

const BRIEF: PrBriefRecord = {
  pr_id: "p1",
  stale: false,
  head_sha: "1234567890abcdef",
  provider: "openai",
  model: "gpt-4.1",
  attempts: 1,
  tokens_in: 8200,
  tokens_out: 1300,
  cost_usd: 0.014,
  generation_ms: 3200,
  generated_at: "2026-12-05T10:00:00Z",
  summary: "Adds rate limiting <b>middleware</b> to the public API.",
  risks: {
    risks: [
      {
        kind: "security",
        title: "Auth surface touched",
        explanation: "The limiter runs before auth, **bold** <i>x</i>.",
        severity: "high",
        file_refs: ["src/middleware/ratelimit.ts:12-18", "package.json"],
      },
      { kind: "perf", title: "Redis round-trip", explanation: "One per request.", severity: "low", file_refs: ["src/a.ts:40"] },
    ],
  },
  review_focus: [
    { file: "src/config.ts", line: 12, reason: "live key committed" },
    { file: "src/api/users.ts", line: 46, reason: "N+1 query" },
  ],
  blast: {
    changed_symbols: [],
    downstream: [
      {
        symbol: "rateLimit",
        callers: [
          { name: "a", file: "src/api/index.ts", line: 23 },
          { name: "b", file: "src/server.ts", line: 88 },
        ],
        endpoints_affected: ["GET /items"],
        crons_affected: [],
      },
    ],
    summary: "1 changed symbol · 2 callers in 2 files",
  },
  inputs: [input("pr_title", "used"), input("blast_radius", "degraded", "ripgrep fallback")],
};

const review = (over: Partial<ReviewRecord> = {}): ReviewRecord =>
  ({
    id: "r1",
    pr_id: "p1",
    agent_id: "a1",
    run_id: "run1",
    agent_name: "Security Reviewer",
    kind: "review",
    verdict: "request_changes",
    summary: "review summary",
    score: 61,
    model: "m",
    created_at: "2026-12-01T00:00:00Z",
    findings: [
      { id: "f1", severity: "CRITICAL", dismissed_at: null },
      { id: "f2", severity: "CRITICAL", dismissed_at: "2026-12-02T00:00:00Z" },
      { id: "f3", severity: "WARNING", dismissed_at: null },
    ],
    ...over,
  }) as unknown as ReviewRecord;

const onOpen = vi.fn();
function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={{ brief, intent, prReview }}>
      {children}
    </NextIntlClientProvider>
  );
}
const renderBrief = () => render(<PrBrief prId="p1" onOpenInDiff={onOpen} />, { wrapper: Providers });
const withBrief = (b: Partial<PrBriefRecord> = {}) => {
  state.brief = { data: { brief: { ...BRIEF, ...b } }, isLoading: false, isError: false };
};

afterEach(cleanup);
beforeEach(() => {
  mutate.mockReset();
  refetch.mockReset();
  onOpen.mockReset();
  state.brief = { data: { brief: null }, isLoading: false, isError: false };
  state.generate = { isPending: false, error: null };
  state.reviews = [];
  state.settings = undefined;
});

describe("PrBrief: states", () => {
  it("AC-37/38: shows the PR Brief section with a Generate brief button when there is no brief", () => {
    renderBrief();
    expect(screen.getByText("PR Brief")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate brief" }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("AC-39: shows the model configured for Risk Brief, else the default", () => {
    renderBrief();
    expect(screen.getByText("Model: gpt-4.1")).toBeInTheDocument();
    cleanup();
    state.settings = { feature_models: { risk_brief: { provider: "openrouter", model: "claude-x" } } };
    renderBrief();
    expect(screen.getByText("Model: claude-x")).toBeInTheDocument();
  });

  it("AC-40/41: a generation shows a skeleton and disables Generate brief", () => {
    state.generate = { isPending: true, error: null };
    renderBrief();
    expect(screen.getByRole("status", { name: "Generating brief…" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate brief" })).toBeDisabled();
  });

  it("AC-41: a generation disables the refresh button and hides the old content behind the skeleton", () => {
    withBrief();
    state.generate = { isPending: true, error: null };
    renderBrief();
    expect(screen.getByRole("button", { name: "Regenerate brief" })).toBeDisabled();
    expect(screen.getByRole("status", { name: "Generating brief…" })).toBeInTheDocument();
    expect(screen.queryByText("Auth surface touched")).toBeNull();
  });

  it("AC-41: Generate brief is disabled while the first generation runs", () => {
    state.generate = { isPending: true, error: null };
    state.brief = { data: { brief: null }, isLoading: false, isError: false };
    renderBrief();
    expect(screen.getByRole("button", { name: "Generate brief" })).toBeDisabled();
  });

  it("AC-42: a newly stored brief is shown without a reload (cache update)", () => {
    const view = renderBrief();
    expect(screen.queryByText("Auth surface touched")).toBeNull();
    withBrief();
    view.rerender(<PrBrief prId="p1" onOpenInDiff={onOpen} />);
    expect(screen.getByText("Auth surface touched")).toBeInTheDocument();
  });

  it("AC-43: a failed generation shows the server message and Retry, and keeps the previous brief", () => {
    withBrief();
    state.generate = { isPending: false, error: new ApiError("No API key for openai (risk_brief). Add it in Settings.", 400) };
    renderBrief();
    expect(screen.getByRole("alert")).toHaveTextContent("No API key for openai (risk_brief). Add it in Settings.");
    expect(screen.getByText("Auth surface touched")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("AC-44: a load error shows a message and Retry", () => {
    state.brief = { isLoading: false, isError: true };
    renderBrief();
    expect(screen.getByText("Couldn't load the PR brief.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("AC-45: a stored brief is shown on load without generating", () => {
    withBrief();
    renderBrief();
    expect(screen.getByText("Auth surface touched")).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("AC-46: refresh sends a generation request", () => {
    withBrief();
    renderBrief();
    fireEvent.click(screen.getByRole("button", { name: "Regenerate brief" }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("AC-47: a stale brief shows a badge with the short head SHA", () => {
    withBrief({ stale: true });
    renderBrief();
    expect(screen.getByText("Stale · generated at 1234567")).toBeInTheDocument();
  });

  it("does not show the stale badge for a fresh brief", () => {
    withBrief();
    renderBrief();
    expect(screen.queryByText(/Stale/)).toBeNull();
  });
});

describe("PrBrief: populated layout", () => {
  it("AC-48: the summary is at the top", () => {
    withBrief();
    renderBrief();
    const summary = screen.getByText(/Adds rate limiting/);
    const row = screen.getByTestId("brief-row");
    expect(summary.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("AC-49/54: Intent and Blast radius sit side by side; Risk areas are in the Intent column", () => {
    withBrief();
    renderBrief();
    const row = screen.getByTestId("brief-row");
    const [left, right] = Array.from(row.children) as HTMLElement[];
    expect(within(left!).getByText("PR intent")).toBeInTheDocument();
    expect(within(left!).getByText("Risk areas")).toBeInTheDocument();
    expect(within(right!).getByText("Blast radius")).toBeInTheDocument();
    expect(within(left!).queryByText("Blast radius")).toBeNull();
  });

  it("AC-50: the blast summary and caller file:line entries are shown", () => {
    withBrief();
    renderBrief();
    expect(screen.getByText("1 changed symbol · 2 callers in 2 files")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "src/api/index.ts:23" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "src/server.ts:88" })).toBeInTheDocument();
  });

  it("AC-51: a missing blast radius says it is unavailable, with the reason", () => {
    withBrief({ blast: undefined, inputs: [input("blast_radius", "missing", "repo not indexed")] });
    renderBrief();
    expect(screen.getByText("Blast radius unavailable: repo not indexed")).toBeInTheDocument();
  });

  it("AC-52: a notice above the summary names each missing input", () => {
    withBrief({
      inputs: [input("intent", "missing", "never detected"), input("linked_issue", "missing", "not found", "#7"), input("pr_title", "used")],
    });
    renderBrief();
    const notice = screen.getByText(/Brief built without/);
    expect(notice).toHaveTextContent("Intent, Linked issue #7");
    expect(notice.compareDocumentPosition(screen.getByText(/Adds rate limiting/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("AC-52: no notice when nothing is missing", () => {
    withBrief();
    renderBrief();
    expect(screen.queryByText(/Brief built without/)).toBeNull();
  });

  it("AC-53: Inputs used is collapsible and lists kind, reference, status and reason", () => {
    withBrief({ inputs: [input("linked_issue", "truncated", "cut to 3000 chars", "#7")] });
    renderBrief();
    expect(screen.queryByText("cut to 3000 chars")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Inputs used \(1\)/ }));
    expect(screen.getByText("Linked issue")).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    expect(screen.getByText("truncated")).toBeInTheDocument();
    expect(screen.getByText(/cut to 3000 chars/)).toBeInTheDocument();
  });

  it("AC-55: the intent's own risk chips are hidden while a brief is shown", () => {
    withBrief();
    renderBrief();
    expect(screen.queryByText("intent-risk-chip")).toBeNull();
  });

  it("the intent chips stay when there is no brief (card is shown on its own)", () => {
    renderBrief();
    expect(screen.getByText("intent-risk-chip")).toBeInTheDocument();
  });
});

describe("PrBrief: risks", () => {
  it("AC-56: shows title, severity word and a severity-coloured icon, and the references", () => {
    withBrief();
    renderBrief();
    const item = screen.getByText("Auth surface touched").closest("li")!;
    expect(within(item).getByText("High")).toBeInTheDocument();
    expect(within(item).getByText("High").style.color).toBe("var(--crit)");
    expect(within(item).getByRole("button", { name: "src/middleware/ratelimit.ts:12-18" })).toBeInTheDocument();
    const low = screen.getByText("Redis round-trip").closest("li")!;
    expect(within(low).getByText("Low").style.color).toBe("var(--sugg)");
  });

  it("AC-57: expanding a risk shows its explanation", () => {
    withBrief();
    renderBrief();
    expect(screen.queryByText(/The limiter runs before auth/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show details: Auth surface touched" }));
    expect(screen.getByText(/The limiter runs before auth/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide details: Auth surface touched" })).toHaveAttribute("aria-expanded", "true");
  });

  it("AC-58: a reference opens Files changed at its start line, a bare path has no line", () => {
    withBrief();
    renderBrief();
    fireEvent.click(screen.getByRole("button", { name: "src/middleware/ratelimit.ts:12-18" }));
    expect(onOpen).toHaveBeenLastCalledWith("src/middleware/ratelimit.ts", 12);
    fireEvent.click(screen.getByRole("button", { name: "package.json" }));
    expect(onOpen).toHaveBeenLastCalledWith("package.json", null);
  });

  it("AC-59: no risks shows the empty message", () => {
    withBrief({ risks: { risks: [] } });
    renderBrief();
    expect(screen.getByText("No notable risks flagged.")).toBeInTheDocument();
  });
});

describe("PrBrief: review focus", () => {
  it("AC-60: lists file:line — reason in stored order under the heading, with the count", () => {
    withBrief();
    renderBrief();
    expect(screen.getByText("Review focus — read these first")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").filter((li) => li.closest("ol"));
    expect(items.map((li) => li.textContent)).toEqual([
      "src/config.ts:12 — live key committed",
      "src/api/users.ts:46 — N+1 query",
    ]);
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("AC-61: no focus items shows a message", () => {
    withBrief({ review_focus: [] });
    renderBrief();
    expect(screen.getByText("No review focus items.")).toBeInTheDocument();
  });

  it("AC-62: activating a focus item opens Files changed at the file and line", () => {
    withBrief();
    renderBrief();
    fireEvent.click(screen.getByRole("button", { name: "src/config.ts:12 — live key committed" }));
    expect(onOpen).toHaveBeenCalledWith("src/config.ts", 12);
  });
});

describe("PrBrief: verdict banner, footer, plain text", () => {
  it("AC-68: with a completed review, the banner shows verdict, counts, score and the brief summary", () => {
    withBrief();
    state.reviews = [review()];
    renderBrief();
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText(/3 findings · 1 blockers/)).toBeInTheDocument();
    expect(screen.getByText("61")).toBeInTheDocument();
    expect(screen.getByText(/Adds rate limiting/)).toBeInTheDocument();
    expect(screen.queryByText("review summary")).toBeNull();
  });

  it("AC-68: uses the newest completed review", () => {
    withBrief();
    state.reviews = [
      review({ id: "old", verdict: "approve", score: 90, created_at: "2026-11-01T00:00:00Z", findings: [] }),
      review(),
    ];
    renderBrief();
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.queryByText("Approve")).toBeNull();
  });

  it("AC-69: without a completed review the summary is shown with no verdict banner", () => {
    withBrief();
    state.reviews = [];
    renderBrief();
    expect(screen.getByText(/Adds rate limiting/)).toBeInTheDocument();
    expect(screen.queryByText("PR SCORE")).toBeNull();
    expect(screen.queryByText("Request changes")).toBeNull();
  });

  it("AC-70: the footer shows model, tokens, cost, generation time and short SHA", () => {
    withBrief();
    renderBrief();
    for (const text of ["gpt-4.1", "8.2K→1.3K", "$0.014", "3.2s", "1234567"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("AC-71: an unknown cost is shown as —", () => {
    withBrief({ cost_usd: null });
    renderBrief();
    const footer = screen.getByText("gpt-4.1").parentElement!;
    expect(within(footer).getByText("—")).toBeInTheDocument();
    expect(within(footer).queryByText(/\$/)).toBeNull();
  });

  it("AC-72: model text is plain text — no Markdown or HTML is interpreted", () => {
    withBrief();
    const { container } = renderBrief();
    expect(screen.getByText("Adds rate limiting <b>middleware</b> to the public API.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show details: Auth surface touched" }));
    expect(screen.getByText("The limiter runs before auth, **bold** <i>x</i>.")).toBeInTheDocument();
    expect(container.querySelector("b, i, strong, em")).toBeNull();
  });
});

describe("PrBrief: keyboard (NFR-6)", () => {
  // Native <button>s give Enter/Space activation; jsdom does not synthesise that from keyDown,
  // so the test asserts the role, that nothing removes the tab stop, and that click triggers the action.
  it("every action is a focusable button that triggers on activation", () => {
    withBrief();
    renderBrief();
    const names = [
      "Regenerate brief",
      "Show details: Auth surface touched",
      "src/middleware/ratelimit.ts:12-18",
      "src/config.ts:12 — live key committed",
    ];
    for (const name of names) {
      const btn = screen.getByRole("button", { name });
      expect(btn.tagName).toBe("BUTTON");
      expect(btn).not.toHaveAttribute("tabindex", "-1");
      expect(btn).not.toBeDisabled();
    }
    fireEvent.click(screen.getByRole("button", { name: "Regenerate brief" }));
    fireEvent.click(screen.getByRole("button", { name: "src/config.ts:12 — live key committed" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("the Generate brief button is a focusable button", () => {
    renderBrief();
    const btn = screen.getByRole("button", { name: "Generate brief" });
    expect(btn.tagName).toBe("BUTTON");
    expect(btn).not.toHaveAttribute("tabindex", "-1");
  });
});
