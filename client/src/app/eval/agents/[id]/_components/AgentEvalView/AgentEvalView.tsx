/* AgentEvalView — /eval/agents/:id. Latest done run's metrics with the change from
   the previous done run, a regression banner, the trend, run history with Compare,
   and the run detail (?run=). Pure rules (deltas, drops) come from lib/eval. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RunEvalControl } from "@/components/eval/RunEvalControl";
import { latestDone, metricDrops, previousDone } from "@/lib/eval";
import { useAgent } from "@/lib/hooks/agents";
import { useAgentEvalRuns } from "@/lib/hooks/eval";
import { CompareDialog } from "./CompareDialog";
import { MetricCards } from "./MetricCards";
import { RegressionBanner } from "./RegressionBanner";
import { RunDetail } from "./RunDetail";
import { RunHistoryTable } from "./RunHistoryTable";
import { TrendChart } from "./TrendChart";
import { s } from "./styles";

export function AgentEvalView({
  agentId,
  runId,
  onRun,
}: {
  agentId: string;
  runId: string | null;
  onRun: (id: string | null) => void;
}) {
  const t = useTranslations("eval");
  const ta = useTranslations("agents");
  const q = useAgentEvalRuns(agentId);
  const agent = useAgent(agentId);
  const [pair, setPair] = React.useState<[EvalRun, EvalRun] | null>(null);

  const runs = React.useMemo(
    () => [...(q.data?.runs ?? [])].sort((a, b) => (a.started_at < b.started_at ? 1 : -1)),
    [q.data],
  );
  const latest = latestDone(runs);
  const previous = latest ? previousDone(runs, latest) : null;
  const name = agent.data?.name ?? "";

  return (
    <AppShell crumb={[{ label: ta("list.breadcrumbLab") }, { label: t("dashboard.title"), href: "/eval" }, { label: name || "…" }]}>
      <div style={s.page}>
        <div style={s.head}>
          <Link href="/eval" style={s.link}>
            {t("agentEval.allAgents")}
          </Link>
          <h1 style={s.h1}>{t("agentEval.title", { name })}</h1>
          <RunEvalControl agentId={agentId} />
        </div>

        {q.isLoading ? (
          <Skeleton height={200} />
        ) : q.isError ? (
          <ErrorState
            title={t("agentEval.loadFailed")}
            body={q.error instanceof Error ? q.error.message : undefined}
            onRetry={() => q.refetch()}
          />
        ) : runs.length === 0 ? (
          <div style={s.muted}>{t("agentEval.noRuns")}</div>
        ) : (
          <>
            <RegressionBanner drops={metricDrops(latest, previous)} />
            {latest && <MetricCards latest={latest} previous={previous} />}
            <h2 style={s.h2}>{t("agentEval.trend")}</h2>
            <TrendChart trend={q.data?.trend ?? []} />
            <RunHistoryTable runs={runs} onCompare={(a, b) => setPair([a, b])} onOpen={(id) => onRun(id)} />
          </>
        )}

        {pair && <CompareDialog a={pair[0]} b={pair[1]} onClose={() => setPair(null)} />}
        {runId && <RunDetail runId={runId} onClose={() => onRun(null)} />}
      </div>
    </AppShell>
  );
}
