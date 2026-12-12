/* MetricCards — recall / precision / grounding of the latest done run: coloured value, trend
   sparkline and the change from the previous done run as signed text ("▲ +4pt"). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { MetricTile } from "@/components/eval/MetricTile";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { completeTrend, deltaDir, deltaPt, formatPct } from "@/lib/eval";
import type { EvalTrendPoint } from "@devdigest/shared";
import { s } from "./styles";

export function MetricCards({
  latest,
  previous,
  trend,
}: {
  latest: EvalRun;
  previous: EvalRun | null;
  trend: EvalTrendPoint[];
}) {
  const t = useTranslations("eval");
  const points = completeTrend(trend);
  return (
    <div style={s.metrics}>
      {EVAL_METRICS.map((m) => {
        const text = previous ? deltaPt(latest.metrics[m.field], previous.metrics[m.field]) : null;
        const dir = previous ? deltaDir(latest.metrics[m.field], previous.metrics[m.field]) : null;
        return (
          <MetricTile
            key={m.field}
            label={t(`metrics.${m.key}`)}
            value={formatPct(latest.metrics[m.field])}
            color={m.color}
            trend={points.map((p) => p[m.field])}
            delta={text ? { text, dir } : null}
            deltaTitle={text ? t("agentEval.vsPrevious", { delta: text }) : undefined}
          />
        );
      })}
    </div>
  );
}
