/* RegressionBanner — names each metric that dropped from the previous done run (AC-69). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { DroppedMetric } from "@/lib/eval";
import { s } from "./styles";

const KEY: Record<DroppedMetric, "recall" | "precision" | "grounding"> = {
  recall: "recall",
  precision: "precision",
  grounding_pass_rate: "grounding",
};

export function RegressionBanner({ drops }: { drops: Array<{ metric: DroppedMetric; pts: number }> }) {
  const t = useTranslations("eval");
  if (drops.length === 0) return null;
  return (
    <div role="alert" style={s.banner}>
      <strong>{t("agentEval.regression")}</strong>
      {drops.map((d) => (
        <span key={d.metric}>{t("agentEval.drop", { metric: t(`metrics.${KEY[d.metric]}`), pts: d.pts })}</span>
      ))}
    </div>
  );
}
