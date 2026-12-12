/* AgentEvalView — /eval/agents/:id. Latest done run's metrics with the change from
   the previous done run, a regression banner, the trend, run history with Compare,
   and the run detail (?run=). Pure rules (deltas, drops) come from lib/eval. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RunEvalControl } from "@/components/eval/RunEvalControl";
import { latestDone, metricDrops, previousDone, sortNewestFirst } from "@/lib/eval";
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

  const runs = React.useMemo(() => sortNewestFirst(q.data?.runs), [q.data]);
  const latest = latestDone(runs);
  const previous = latest ? previousDone(runs, latest) : null;
  const name = agent.data?.name ?? "";
  const model = latest?.model ?? agent.data?.model;

  return (
    <AppShell crumb={[{ label: ta("list.breadcrumbLab") }, { label: t("dashboard.title"), href: "/eval" }, { label: name || "…" }]}>
      <div style={s.page}>
        <Link href="/eval" style={s.back}>
          <Icon.ChevronLeft size={14} aria-hidden />
          {t("agentEval.allAgents")}
        </Link>
        <div style={s.head}>
          <div style={s.headMain}>
            <div style={s.titleRow}>
              <h1 style={s.h1}>{name}</h1>
              {model && <Badge mono>{model}</Badge>}
            </div>
            {runs.length > 0 && (
              <p style={s.subtitle}>
                {t("agentEval.subtitle", { runs: runs.length, cases: runs[0]?.metrics.cases_total ?? 0 })}
              </p>
            )}
          </div>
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
            {latest && <RegressionBanner drops={metricDrops(latest, previous)} version={latest.prompt_version} />}
            {latest && <MetricCards latest={latest} previous={previous} trend={q.data?.trend ?? []} />}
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
