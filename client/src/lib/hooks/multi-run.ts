/* hooks/multi-run.ts — React Query hooks for the multi-agent review (SPEC-04):
   per-agent run estimates, one multi-run, and its lanes (ordinary runs/reviews). */
"use client";

import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { usePrReviews } from "./reviews";
import type { AgentRunEstimate, MultiRunDetail, MultiRunSummary, ReviewRecord, RunSummary } from "@devdigest/shared";

/** Poll interval while at least one lane of the multi-run is running (NFR-3). */
export const MULTI_RUN_POLL_MS = 3000;

/** Mean duration/cost of each agent's last runs (one server query; no LLM calls). */
/** `enabled: false` defers the fetch (e.g. until the PR-page picker opens): every PR-page
 *  visit otherwise costs one more request against the API's per-IP rate limit. */
export function useAgentRunEstimates({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["agent-run-estimates"],
    queryFn: () => api.get<AgentRunEstimate[]>("/agents/run-estimates"),
    enabled,
  });
}

/** One multi-run: its PR and the ids of its lane runs. 404 → error (not retried). */
export function useMultiRun(id: string | null | undefined) {
  return useQuery({
    queryKey: ["multi-run", id],
    queryFn: () => api.get<MultiRunDetail>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    retry: false,
  });
}

/** The repo's recent multi-runs, newest first; polls while any of them still has a running lane. */
export function useMultiRuns(repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["multi-runs", repoId],
    queryFn: () => api.get<MultiRunSummary[]>(`/multi-agent-runs?repoId=${encodeURIComponent(repoId ?? "")}`),
    enabled: !!repoId,
    refetchInterval: (query) =>
      (query.state.data ?? []).some((r) => r.running_count > 0) ? MULTI_RUN_POLL_MS : false,
  });
}

// Lanes by agent name; lanes of a deleted agent (null name) go last.
function byAgentName(a: RunSummary, b: RunSummary): number {
  if (a.agent_name == null && b.agent_name == null) return 0;
  if (a.agent_name == null) return 1;
  if (b.agent_name == null) return -1;
  return a.agent_name.localeCompare(b.agent_name);
}

export interface MultiRunLanes {
  lanes: RunSummary[];
  reviews: ReviewRecord[];
  anyRunning: boolean;
  isLoading: boolean;
}

/**
 * The lanes of a multi-run, read from the PR's ordinary run list and reviews.
 * Polls every MULTI_RUN_POLL_MS while one of the lanes runs and stops when all are final.
 */
export function useMultiRunLanes(
  prId: string | null | undefined,
  runIds: string[],
): MultiRunLanes {
  const qc = useQueryClient();
  const runsQuery = useQuery({
    queryKey: ["pr-runs", prId],
    queryFn: () => api.get<RunSummary[]>(`/pulls/${prId}/runs`),
    enabled: !!prId,
    refetchInterval: (query) =>
      (query.state.data ?? []).some((r) => runIds.includes(r.run_id) && r.status === "running")
        ? MULTI_RUN_POLL_MS
        : false,
  });
  const reviewsQuery = usePrReviews(prId);

  const lanes = React.useMemo(
    () => (runsQuery.data ?? []).filter((r) => runIds.includes(r.run_id)).sort(byAgentName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runsQuery.data, runIds.join(",")],
  );
  const reviews = React.useMemo(
    () => (reviewsQuery.data ?? []).filter((r) => r.run_id != null && runIds.includes(r.run_id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reviewsQuery.data, runIds.join(",")],
  );

  // A lane turning final means its review is stored: re-read the reviews once per change of that set.
  const finishedKey = lanes
    .filter((l) => l.status !== "running")
    .map((l) => l.run_id)
    .sort()
    .join(",");
  React.useEffect(() => {
    if (finishedKey && prId) qc.invalidateQueries({ queryKey: ["reviews", prId] });
  }, [finishedKey, prId, qc]);

  return {
    lanes,
    reviews,
    anyRunning: lanes.some((l) => l.status === "running"),
    isLoading: runsQuery.isLoading || reviewsQuery.isLoading,
  };
}
