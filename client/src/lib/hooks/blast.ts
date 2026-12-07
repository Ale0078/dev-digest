/* hooks/blast.ts — Blast Radius block on the PR Overview tab.
   Keys: ["blast", prId], ["prior-prs", prId]. The blast route only reads the
   precomputed repo-intel index (no LLM, no reparse). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadius, PriorPrsResponse } from "@devdigest/shared";

export const blastKey = (prId: string | null | undefined) => ["blast", prId] as const;
export const priorPrsKey = (prId: string | null | undefined) => ["prior-prs", prId] as const;

const POLL_MS = 3000;
const POLL_MAX_UPDATES = 40;

/** `pollWhileSha`: after a resync, keep refetching until `indexed_sha` moves off this value
    (`undefined` = not polling; `null` = polling from a "no index yet" state). */
export function useBlastRadius(
  prId: string | null | undefined,
  opts: { pollWhileSha?: string | null } = {},
) {
  const { pollWhileSha } = opts;
  return useQuery({
    queryKey: blastKey(prId),
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: !!prId,
    refetchInterval: (query) =>
      pollWhileSha !== undefined &&
      query.state.data?.indexed_sha === pollWhileSha &&
      query.state.dataUpdateCount < POLL_MAX_UPDATES
        ? POLL_MS
        : false,
  });
}

export function usePriorPrs(prId: string | null | undefined) {
  return useQuery({
    queryKey: priorPrsKey(prId),
    queryFn: () => api.get<PriorPrsResponse>(`/pulls/${prId}/prior-prs`),
    enabled: !!prId,
    staleTime: 600_000,
  });
}
