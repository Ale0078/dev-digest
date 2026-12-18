import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MULTI_RUN_POLL_MS, useMultiRunLanes, useMultiRuns } from "./multi-run";
import { api } from "../api";

vi.mock("../api", () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() } }));

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

function run(id: string, name: string | null, status: string) {
  return {
    run_id: id, agent_id: `a-${id}`, agent_name: name, provider: null, model: null, status, error: null,
    duration_ms: null, tokens_in: null, tokens_out: null, cost_usd: null, findings_count: null,
    grounding: null, ran_at: null, score: null, blockers: null,
  };
}

const runCalls = () => vi.mocked(api.get).mock.calls.filter(([url]) => String(url).endsWith("/runs")).length;
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("useMultiRunLanes polling", () => {
  it("polls every 3 s while a lane runs, stops once all are final (AC-26, NFR-3, NFR-7)", async () => {
    vi.useFakeTimers();
    let running = true;
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.endsWith("/runs"))
        return [run("r1", "Zed", "done"), run("r2", "Alpha", running ? "running" : "done"), run("other", "X", "running")];
      return [];
    });

    const { result } = renderHook(() => useMultiRunLanes("pr1", ["r1", "r2"]), { wrapper: wrapper() });
    await tick(0);
    // Expected: only the multi-run's lanes are returned, sorted by agent name.
    expect(result.current.lanes.map((l) => l.run_id)).toEqual(["r2", "r1"]);
    // Expected: one lane is running.
    expect(result.current.anyRunning).toBe(true);
    const first = runCalls();

    await tick(MULTI_RUN_POLL_MS);
    // Expected: the runs list was read again within 3 s.
    expect(runCalls()).toBeGreaterThan(first);

    running = false;
    await tick(MULTI_RUN_POLL_MS + 100);
    // Expected: the finished lane shows without a reload.
    expect(result.current.anyRunning).toBe(false);

    const settled = runCalls();
    await tick(10_000);
    // Expected: all lanes are final, so no further /runs request in 10 s (a foreign running run is ignored).
    expect(runCalls()).toBe(settled);
  });

  it("returns reviews of its lanes only and puts a deleted agent's lane last", async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.endsWith("/runs")) return [run("r1", null, "done"), run("r2", "Beta", "done")];
      return [{ id: "v1", run_id: "r2", findings: [] }, { id: "v2", run_id: "zzz", findings: [] }];
    });
    const { result } = renderHook(() => useMultiRunLanes("pr1", ["r1", "r2"]), { wrapper: wrapper() });
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));
    // Expected: null agent_name sorts last.
    expect(result.current.lanes.map((l) => l.run_id)).toEqual(["r2", "r1"]);
    // Expected: a review of another run is excluded.
    expect(result.current.reviews.map((r) => r.id)).toEqual(["v1"]);
  });
});

describe("useMultiRuns", () => {
  const summary = (running: number) => ({
    id: "m1", pr_id: "p1", repo_id: "r1", pr_number: 1, pr_title: "T", created_at: "2026-12-18T10:00:00.000Z",
    agent_count: 2, running_count: running, failed_count: 0,
  });

  it("AC-51 does not fetch without a repo id", async () => {
    renderHook(() => useMultiRuns(undefined), { wrapper: wrapper() });
    await act(async () => {});
    // Expected: no request while the repo is unknown.
    expect(api.get).not.toHaveBeenCalled();
  });

  it("polls every 3 s while a run has a running lane and stops when none runs", async () => {
    vi.useFakeTimers();
    let running = 1;
    vi.mocked(api.get).mockImplementation(async () => [summary(running)]);
    const { result } = renderHook(() => useMultiRuns("r1"), { wrapper: wrapper() });
    await tick(0);
    // Expected: the list is requested for that repo.
    expect(vi.mocked(api.get).mock.calls[0]![0]).toBe("/multi-agent-runs?repoId=r1");
    expect(result.current.data).toHaveLength(1);
    await tick(MULTI_RUN_POLL_MS);
    // Expected: a second fetch happened because a lane runs.
    expect(vi.mocked(api.get).mock.calls.length).toBe(2);
    running = 0;
    await tick(MULTI_RUN_POLL_MS);
    const settled = vi.mocked(api.get).mock.calls.length;
    await tick(MULTI_RUN_POLL_MS * 3);
    // Expected: polling stopped once nothing is running.
    expect(vi.mocked(api.get).mock.calls.length).toBe(settled);
  });
});
