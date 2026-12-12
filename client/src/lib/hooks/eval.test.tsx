import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAgentEvalRuns } from "./eval";
import { api } from "../api";
import { makeRun } from "@/components/eval/fixtures";

vi.mock("../api", () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() } }));

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe("useAgentEvalRuns polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("refetches within 5 s while a run is running and stops once it is done", async () => {
    const get = vi.mocked(api.get);
    get.mockResolvedValueOnce({ runs: [makeRun({ status: "running" })], trend: [] });
    get.mockResolvedValue({ runs: [makeRun({ status: "done" })], trend: [] });

    const { result } = renderHook(() => useAgentEvalRuns("agent-1"), { wrapper: wrapper() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    // Expected: the first read shows the running run.
    expect(result.current.data?.runs[0]?.status).toBe("running");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    // Expected: within 5 s the hook read again and now shows the done run.
    expect(result.current.data?.runs[0]?.status).toBe("done");

    const calls = get.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    // Expected: with no run in progress, polling stops.
    expect(get.mock.calls.length).toBe(calls);
  });
});
