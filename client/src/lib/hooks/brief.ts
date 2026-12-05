/* hooks/brief.ts — PR Brief. Key: ["pr-brief", prId].
   Generation is synchronous on the server (one model call), so the mutation's
   result replaces the cached brief directly. GET never triggers a generation. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { PrBriefRecord, PrBriefResponse } from "@devdigest/shared";

export const prBriefKey = (prId: string | null | undefined) => ["pr-brief", prId] as const;

export function usePrBrief(prId: string | null | undefined) {
  return useQuery({
    queryKey: prBriefKey(prId),
    queryFn: () => api.get<PrBriefResponse>(`/pulls/${prId}/brief`),
    enabled: !!prId,
  });
}

export function useGenerateBrief(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrBriefRecord>(`/pulls/${prId}/brief`),
    onSuccess: (brief) => qc.setQueryData<PrBriefResponse>(prBriefKey(prId), { brief }),
  });
}
