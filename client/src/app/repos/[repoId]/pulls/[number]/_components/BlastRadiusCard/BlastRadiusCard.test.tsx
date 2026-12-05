import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { BlastRadius, PriorPrsResponse } from "@devdigest/shared";
import blastMessages from "../../../../../../../../messages/en/blast.json";

const state: {
  blast: { data?: BlastRadius; isLoading: boolean; isError: boolean };
  prior: { data?: PriorPrsResponse };
} = { blast: { isLoading: false, isError: false }, prior: {} };
const resyncMutate = vi.fn();

vi.mock("@/lib/hooks/blast", () => ({
  useBlastRadius: () => ({ ...state.blast, refetch: vi.fn() }),
  usePriorPrs: () => state.prior,
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useResyncRepoIntel: () => ({ mutate: resyncMutate, isPending: false, isError: false }),
}));

import { BlastRadiusCard } from "./BlastRadiusCard";

const ITEMS = "src/api/public/items.ts";
const BLAST: BlastRadius = {
  changed_symbols: [
    { name: "rateLimit", file: "src/middleware/ratelimit.ts", kind: "function" },
    { name: "bucketKey", file: "src/middleware/ratelimit.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "rateLimit",
      callers: [
        { name: "publicRouter", file: ITEMS, line: 23, endpoints: ["GET /api/public/items"], crons: [] },
        { name: "buildServer", file: "src/server.ts", line: 88, endpoints: [], crons: [] },
      ],
      endpoints_affected: ["GET /api/public/items"],
      crons_affected: [],
    },
    {
      symbol: "bucketKey",
      callers: [
        { name: "resetBuckets", file: "src/jobs/reset-buckets.ts", line: 14, endpoints: [], crons: ["0 * * * *"] },
      ],
      endpoints_affected: [],
      crons_affected: ["0 * * * *"],
    },
  ],
  summary: "s",
  stats: { symbols: 2, callers: 3, endpoints: 1, crons: 1 },
  degraded: false,
  reason: null,
  indexed_sha: "9f8e7d6c5b4a",
  limits: { max_callers_per_symbol: 2, bfs_depth: 1 },
};

function renderCard() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: blastMessages }}>
      <BlastRadiusCard prId="p1" repoId="r1" repoFullName="acme/payments-api" headSha="headsha" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  resyncMutate.mockReset();
  state.blast = { data: BLAST, isLoading: false, isError: false };
  state.prior = {};
});
afterEach(cleanup);

describe("BlastRadiusCard", () => {
  it("renders title and stats", () => {
    renderCard();
    expect(screen.getByText("Blast radius")).toBeTruthy();
    expect(screen.getByText("symbols")).toBeTruthy();
    expect(screen.getByText("callers")).toBeTruthy();
    expect(screen.getByText("endpoint")).toBeTruthy();
    expect(screen.getByText("cron/job")).toBeTruthy();
  });

  it("lists symbols in server order and expands / collapses", () => {
    renderCard();
    const rows = screen.getAllByRole("button", { name: /rateLimit|bucketKey/ });
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("rateLimit"),
      expect.stringContaining("bucketKey"),
    ]);
    const first = screen.getByRole("button", { name: /rateLimit/ });
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("link", { name: "src/jobs/reset-buckets.ts:14" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /bucketKey/ }));
    expect(screen.getByRole("link", { name: "src/jobs/reset-buckets.ts:14" })).toBeTruthy();
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: `${ITEMS}:23` })).toBeNull();
  });

  it("links a caller to the exact line at the indexed sha", () => {
    renderCard();
    expect(screen.getByRole("link", { name: `${ITEMS}:23` }).getAttribute("href")).toBe(
      `https://github.com/acme/payments-api/blob/9f8e7d6c5b4a/${ITEMS}#L23`,
    );
  });

  it("falls back to the PR head sha when there is no indexed sha", () => {
    state.blast = { data: { ...BLAST, indexed_sha: null }, isLoading: false, isError: false };
    renderCard();
    expect(screen.getByRole("link", { name: `${ITEMS}:23` }).getAttribute("href")).toContain("/blob/headsha/");
  });

  it("shows the caller count capped label at the limit", () => {
    renderCard();
    expect(screen.getByText("2 callers (limit)")).toBeTruthy();
    expect(screen.getByText("1 caller")).toBeTruthy();
  });

  it("renders endpoint and cron chips once per symbol, apart from each other and not per caller", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /bucketKey/ }));
    // rateLimit has two callers but its endpoint appears once (symbol level, not per caller).
    expect(screen.getAllByText("GET /api/public/items")).toHaveLength(1);
    // Cron chip carries the human label.
    const cron = screen.getByText("0 * * * * (hourly)");
    const endpoint = screen.getByText("GET /api/public/items");
    expect(cron.parentElement).not.toBe(endpoint.parentElement);
    // The chips sit under the caller list.
    const list = screen.getAllByRole("list")[0]!;
    expect(list.compareDocumentPosition(endpoint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the caller function name as the link title, not as visible text", () => {
    renderCard();
    expect(screen.queryByText("publicRouter")).toBeNull();
    expect(screen.getByRole("link", { name: `${ITEMS}:23` }).closest("[title]")?.getAttribute("title")).toBe(
      "publicRouter",
    );
  });

  it("renders the changed symbol as name()", () => {
    renderCard();
    expect(screen.getByText("rateLimit()")).toBeTruthy();
  });

  it("shows clear text when there are no downstream callers", () => {
    state.blast = {
      data: { ...BLAST, downstream: [], stats: { symbols: 2, callers: 0, endpoints: 0, crons: 0 } },
      isLoading: false,
      isError: false,
    };
    renderCard();
    expect(screen.getByText("2 changed symbols, no downstream callers found.")).toBeTruthy();
  });

  it("partial index → reason badge and a working Resync button", () => {
    state.blast = { data: { ...BLAST, degraded: true, reason: "index_partial" }, isLoading: false, isError: false };
    renderCard();
    expect(screen.getByText("Index degraded: index is partial")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resync" }));
    expect(resyncMutate).toHaveBeenCalledTimes(1);
  });

  it("flag_off → badge without Resync", () => {
    state.blast = { data: { ...BLAST, degraded: true, reason: "flag_off" }, isLoading: false, isError: false };
    renderCard();
    expect(screen.getByText("Index degraded: repo index is turned off")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resync" })).toBeNull();
  });

  it("Graph toggle renders the svg and legend", () => {
    renderCard();
    const graphBtn = screen.getByRole("button", { name: "Graph" });
    fireEvent.click(graphBtn);
    expect(graphBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("img", { name: "Blast radius graph" })).toBeTruthy();
    expect(screen.getByText("endpoints affected")).toBeTruthy();
  });

  it("prior PRs: count badge and expand", () => {
    state.prior = {
      data: {
        history: [
          { pr_number: 450, title: "Tune limiter", merged_at: "2026-03-01T00:00:00Z", author: "ann", files_overlap: ["a.ts"], notes: "" },
        ],
        unavailable_reason: null,
      },
    };
    renderCard();
    const toggle = screen.getByRole("button", { name: /Prior PRs touching these files/ });
    expect(toggle.textContent).toContain("1");
    expect(screen.queryByText("#450 Tune limiter")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("link", { name: "#450 Tune limiter" }).getAttribute("href")).toBe(
      "https://github.com/acme/payments-api/pull/450",
    );
  });

  it("prior PRs: unavailable reason is explained", () => {
    state.prior = { data: { history: [], unavailable_reason: "github_error" } };
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Prior PRs touching these files/ }));
    expect(screen.getByText(/GitHub could not be reached/)).toBeTruthy();
  });
});
