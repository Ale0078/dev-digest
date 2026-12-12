/* RegressionBanner — names each metric that dropped from the previous done run (AC-69). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { DroppedMetric } from "@/lib/eval";
import { s } from "./styles";

const KEY: Record<DroppedMetric, "recall" | "precision" | "grounding"> = {
  recall: "recall",
  precision: "precision",
  grounding_pass_rate: "grounding",
};

export function RegressionBanner({
  drops,
  version,
}: {
  drops: Array<{ metric: DroppedMetric; pts: number }>;
  version: number;
}) {
  const t = useTranslations("eval");
  if (drops.length === 0) return null;
  return (
    <div role="alert" style={s.banner}>
      {drops.map((d) => (
        <div key={d.metric} style={s.bannerLine}>
          <Icon.AlertTriangle size={16} style={{ color: "var(--warn)" }} aria-hidden />
          <span>
            <strong>{t("agentEval.dropHead", { metric: t(`metrics.${KEY[d.metric]}`), pts: d.pts })}</strong>{" "}
            {t("agentEval.dropTail", { version })}
          </span>
        </div>
      ))}
    </div>
  );
}
