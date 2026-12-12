/* MetricCards — recall / precision / grounding of the latest done run, each with the
   change from the previous done run as text ("+4pt"). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { MetricTile } from "@/components/eval/MetricTile";
import { deltaPt, formatPct } from "@/lib/eval";
import { s } from "./styles";

const METRICS = [
  ["recall", "recall"],
  ["precision", "precision"],
  ["grounding_pass_rate", "grounding"],
] as const;

export function MetricCards({ latest, previous }: { latest: EvalRun; previous: EvalRun | null }) {
  const t = useTranslations("eval");
  return (
    <div style={s.metrics}>
      {METRICS.map(([field, key]) => {
        const d = previous ? deltaPt(latest.metrics[field], previous.metrics[field]) : null;
        return (
          <MetricTile
            key={field}
            label={t(`metrics.${key}`)}
            value={formatPct(latest.metrics[field])}
            deltaText={d ? t("agentEval.vsPrevious", { delta: d }) : null}
          />
        );
      })}
    </div>
  );
}
