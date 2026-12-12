/* TrendChart — recall / precision / grounding per done run, oldest to newest. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { LineChart } from "@devdigest/ui";
import type { EvalTrendPoint } from "@devdigest/shared";

export function TrendChart({ trend }: { trend: EvalTrendPoint[] }) {
  const t = useTranslations("eval");
  if (trend.length === 0) return null;
  return (
    <LineChart
      yMin={0}
      yMax={1}
      series={[
        { name: t("metrics.recall"), color: "var(--accent)", data: trend.map((p) => p.recall ?? 0) },
        { name: t("metrics.precision"), color: "var(--ok)", data: trend.map((p) => p.precision ?? 0) },
        { name: t("metrics.grounding"), color: "var(--warn)", data: trend.map((p) => p.grounding_pass_rate ?? 0) },
      ]}
    />
  );
}
