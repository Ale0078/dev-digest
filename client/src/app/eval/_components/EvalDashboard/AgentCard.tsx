/* AgentCard — latest eval run of one agent; opens /eval/agents/<id> (AC-74, AC-76). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { EvalDashboard } from "@devdigest/shared";
import { RunProgress } from "@/components/eval/RunProgress";
import { formatPct, formatRunTime, isRunning } from "@/lib/eval";
import { s } from "./styles";

export function AgentCard({ item }: { item: EvalDashboard["agents"][number] }) {
  const t = useTranslations("eval");
  const run = item.last_run;
  return (
    <Link href={`/eval/agents/${item.agent_id}`} style={s.card}>
      <div style={s.cardHead}>
        <span style={s.name}>{item.agent_name}</span>
        <Badge mono>{item.model}</Badge>
        <Badge mono>v{run.prompt_version}</Badge>
        <Badge bg="transparent">{t(`runStatus.${run.status}`)}</Badge>
      </div>
      <div style={s.muted}>{t("dashboard.cardRun", { when: formatRunTime(run.started_at) })}</div>
      {isRunning(run) ? (
        <RunProgress run={run} />
      ) : (
        <div style={s.muted}>
          {t("dashboard.cardPassed", { passed: run.metrics.cases_passed, total: run.metrics.cases_total })}
        </div>
      )}
      <div style={s.metrics} className="tnum">
        <span>
          {t("metrics.recall")}: {formatPct(run.metrics.recall)}
        </span>
        <span>
          {t("metrics.precision")}: {formatPct(run.metrics.precision)}
        </span>
        <span>
          {t("metrics.grounding")}: {formatPct(run.metrics.grounding_pass_rate)}
        </span>
      </div>
    </Link>
  );
}
