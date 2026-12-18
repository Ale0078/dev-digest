/* hooks/ci.ts — React Query hooks for Export to CI (wizard, CI tab, CI Runs page). */
"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  AgentCiOverview,
  CiExport,
  CiExportInputBody,
  CiPreview,
  CiPreviewInputBody,
  CiRefreshResult,
  CiRunListPage,
} from "@devdigest/shared";

/** Installations + run history (20/page) of one agent. */
export function useAgentCi(agentId: string | null | undefined, page = 1) {
  return useQuery({
    queryKey: ["ci", "agent", agentId, page],
    queryFn: () => api.get<AgentCiOverview>(`/agents/${agentId}/ci?page=${page}`),
    enabled: !!agentId,
    placeholderData: keepPreviousData,
  });
}

/** Every CI run of the workspace (50/page). */
export function useCiRuns(page = 1) {
  return useQuery({
    queryKey: ["ci", "runs", page],
    queryFn: () => api.get<CiRunListPage>(`/ci/runs?page=${page}`),
    placeholderData: keepPreviousData,
  });
}

/** Pull new runs from GitHub; any CI view is stale afterwards. */
export function useRefreshCi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CiRefreshResult>("/ci/refresh"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ci"] }),
  });
}

/** Bundle preview; the wizard calls it on Continue from Configure. */
export function useCiPreview(agentId: string) {
  return useMutation({
    mutationFn: (body: CiPreviewInputBody) => api.post<CiPreview>(`/agents/${agentId}/ci/preview`, body),
  });
}

/** Open (or update) the export PR. */
export function useExportCi(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CiExportInputBody) => api.post<CiExport>(`/agents/${agentId}/export-ci`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ci"] }),
  });
}

/** Download the bundle as a zip (records the installation without a PR). */
export function useExportCiZip(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CiExportInputBody) => api.download(`/agents/${agentId}/export-ci/zip`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ci"] }),
  });
}
