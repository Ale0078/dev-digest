/* AgentCard — one full-width row per agent: latest eval run, recall trend and the three
   metrics; the whole row opens /eval/agents/<id> (AC-74, AC-76). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Icon, Sparkline } from "@devdigest/ui";
import type { EvalDashboard, EvalRun } from "@devdigest/shared";
import { RunProgress } from "@/components/eval/RunProgress";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { doneRecallSeries, formatPct, formatRunTime, isRunning } from "@/lib/eval";
import { s } from "./styles";

export function AgentCard({
  item,
  recentRuns,
}: {
  item: EvalDashboard["agents"][number];
  recentRuns: EvalRun[];
}) {
  const t = useTranslations("eval");
  const run = item.last_run;
  const series = doneRecallSeries(recentRuns, item.agent_id);
  const line = t("dashboard.cardLine", {
    version: run.prompt_version,
    when: formatRunTime(run.started_at),
    passed: run.metrics.cases_passed,
    total: run.metrics.cases_total,
  });
  return (
    <Link href={`/eval/agents/${item.agent_id}`} style={s.card}>
      <span style={s.iconTile} aria-hidden>
        <Icon.Cpu size={18} />
      </span>
      <div style={s.cardMain}>
        <div style={s.cardHead}>
          <span style={s.name}>{item.agent_name}</span>
          <Badge mono>{item.model}</Badge>
        </div>
        <div style={s.muted}>
          {line}
          {run.status !== "done" && ` · ${t(`runStatus.${run.status}`)}`}
        </div>
        {isRunning(run) && <RunProgress run={run} />}
      </div>
      {series.length >= 2 && <Sparkline data={series} color="var(--accent)" w={90} h={28} />}
      <div style={s.metrics} className="tnum">
        {EVAL_METRICS.map((m) => (
          <div key={m.key} style={s.metric}>
            <span style={s.metricLabel}>{t(`metricsShort.${m.key}`)}</span>
            <span style={{ ...s.metricValue, color: m.color }}>{formatPct(run.metrics[m.field])}</span>
          </div>
        ))}
      </div>
      <Icon.ChevronRight size={16} style={{ color: "var(--text-muted)" }} aria-hidden />
    </Link>
  );
}
