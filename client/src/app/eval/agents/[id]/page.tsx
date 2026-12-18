/* /eval/agents/:id — one agent's eval page: metrics, trend, run history, Compare and
   run detail. URL state: ?run=<id> opens a run's detail. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AgentEvalView } from "./_components/AgentEvalView";

export default function AgentEvalPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const runId = search.get("run");
  const setRun = (r: string | null) => router.replace(r ? `/eval/agents/${id}?run=${r}` : `/eval/agents/${id}`);
  return <AgentEvalView agentId={id} runId={runId} onRun={setRun} />;
}
