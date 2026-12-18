/* TrendChart — recall / precision / grounding per done run, oldest to newest, with a legend.
   Points with an unknown metric are left out (the chart would draw them as 0). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { LineChart, SectionLabel } from "@devdigest/ui";
import type { EvalTrendPoint } from "@devdigest/shared";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { completeTrend, trendYMin } from "@/lib/eval";
import { s } from "./styles";

export function TrendChart({ trend }: { trend: EvalTrendPoint[] }) {
  const t = useTranslations("eval");
  const points = completeTrend(trend);
  if (points.length === 0) return null;
  return (
    <div style={s.card}>
      <SectionLabel
        icon="TrendingUp"
        right={
          <div style={s.legend}>
            {EVAL_METRICS.map((m) => (
              <span key={m.key} style={s.legendItem}>
                <span aria-hidden style={{ ...s.swatch, background: m.color }} />
                {t(`metrics.${m.key}`)}
              </span>
            ))}
          </div>
        }
      >
        {t("agentEval.trend")}
      </SectionLabel>
      <LineChart
        yMin={trendYMin(points)}
        yMax={1}
        h={220}
        w={1200}
        series={EVAL_METRICS.map((m) => ({
          name: t(`metrics.${m.key}`),
          color: m.color,
          data: points.map((p) => p[m.field]),
        }))}
      />
    </div>
  );
}
