/* hooks/context.ts — React Query hooks for Project Context (SPEC-01): one
   document's text, and the document attachments of an agent or a skill.
   Keys: ["context-file", repoId, path], ["agent-context", id], ["skill-context", id].
   The document list itself (`useContextFiles`, key ["context", repoId]) lives in core.ts. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { AgentContext, ContextFileText, SkillContext } from "../types";

export function useContextFile(repoId: string | null | undefined, path: string | null | undefined) {
  return useQuery({
    queryKey: ["context-file", repoId, path],
    queryFn: () =>
      api.get<ContextFileText>(`/repos/${repoId}/context/file?path=${encodeURIComponent(path ?? "")}`),
    enabled: !!repoId && !!path,
  });
}

export function useAgentContext(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["agent-context", agentId],
    queryFn: () => api.get<AgentContext>(`/agents/${agentId}/context`),
    enabled: !!agentId,
  });
}

/** Replace the agent's attached documents (ordered paths). */
export function useSetAgentContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, paths }: { agentId: string; paths: string[] }) =>
      api.put<AgentContext>(`/agents/${agentId}/context`, { paths }),
    onSuccess: (_d, { agentId }) => {
      qc.invalidateQueries({ queryKey: ["agent-context", agentId] });
      qc.invalidateQueries({ queryKey: ["context"] }); // "Used by N agents"
    },
  });
}

export function useSkillContext(skillId: string | null | undefined) {
  return useQuery({
    queryKey: ["skill-context", skillId],
    queryFn: () => api.get<SkillContext>(`/skills/${skillId}/context`),
    enabled: !!skillId,
  });
}

/** Replace the skill's attached documents; every agent using it inherits them. */
export function useSetSkillContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ skillId, paths }: { skillId: string; paths: string[] }) =>
      api.put<SkillContext>(`/skills/${skillId}/context`, { paths }),
    onSuccess: (_d, { skillId }) => {
      qc.invalidateQueries({ queryKey: ["skill-context", skillId] });
      qc.invalidateQueries({ queryKey: ["agent-context"] });
      qc.invalidateQueries({ queryKey: ["context"] });
    },
  });
}
