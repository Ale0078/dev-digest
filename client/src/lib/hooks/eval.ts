/* hooks/eval.ts — React Query hooks for the eval pipeline (cases, runs, dashboard).
   Keys go from generic to specific: ["eval", "cases", agentId], ["eval", "runs", agentId],
   ["eval", "run", id], ["eval", "case", id], ["eval", "dashboard"]. Every mutation
   invalidates ["eval"]; a finding conversion or case delete also invalidates ["reviews"] (the card's
   action becomes "Open eval case"). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { anyRunning } from "../eval";
import type {
  EvalAgentRuns,
  EvalCase,
  EvalCaseFromFinding,
  EvalCaseInput,
  EvalCaseList,
  EvalCaseUpdate,
  EvalDashboard,
  EvalRunRecord,
  EvalRunStart,
} from "@devdigest/shared";

/** While a run is in progress, progress is re-read at least this often (AC-38). */
export const EVAL_POLL_MS = 3000;

export function useAgentEvalCases(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["eval", "cases", agentId],
    queryFn: () => api.get<EvalCaseList>(`/agents/${agentId}/eval-cases`),
    enabled: !!agentId,
  });
}

export function useEvalCase(id: string | null | undefined) {
  return useQuery({
    queryKey: ["eval", "case", id],
    queryFn: () => api.get<EvalCase>(`/eval-cases/${id}`),
    enabled: !!id,
  });
}

export function useAgentEvalRuns(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["eval", "runs", agentId],
    queryFn: () => api.get<EvalAgentRuns>(`/agents/${agentId}/eval-runs`),
    enabled: !!agentId,
    refetchInterval: (q) => (anyRunning(q.state.data?.runs) ? EVAL_POLL_MS : false),
  });
}

export function useEvalRun(id: string | null | undefined) {
  return useQuery({
    queryKey: ["eval", "run", id],
    queryFn: () => api.get<EvalRunRecord>(`/eval-runs/${id}`),
    enabled: !!id,
    refetchInterval: (q) => (anyRunning(q.state.data ? [q.state.data] : null) ? EVAL_POLL_MS : false),
  });
}

export function useEvalDashboard() {
  return useQuery({
    queryKey: ["eval", "dashboard"],
    queryFn: () => api.get<EvalDashboard>("/eval/dashboard"),
    refetchInterval: (q) => {
      const d = q.state.data;
      return anyRunning(d ? [...d.agents.map((a) => a.last_run), ...d.recent_runs] : null) ? EVAL_POLL_MS : false;
    },
  });
}

export function useCreateEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalCaseInput) => api.post<EvalCase>(`/agents/${agentId}/eval-cases`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["eval"] }),
  });
}

export function useCreateEvalCaseFromFinding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ findingId, ...body }: EvalCaseFromFinding & { findingId: string }) =>
      api.post<EvalCase>(`/findings/${findingId}/eval-case`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eval"] });
      qc.invalidateQueries({ queryKey: ["reviews"] });
    },
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: EvalCaseUpdate & { id: string }) => api.put<EvalCase>(`/eval-cases/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["eval"] }),
  });
}

export function useConfirmEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<EvalCase>(`/eval-cases/${id}/confirm`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["eval"] }),
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/eval-cases/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eval"] });
      qc.invalidateQueries({ queryKey: ["reviews"] });
    },
  });
}

export function useStartEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalRunStart>(`/agents/${agentId}/eval-runs`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["eval"] }),
  });
}
