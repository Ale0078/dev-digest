/* LaneHeader — agent icon, name, status/score ring and duration · cost of one lane. */
"use client";

import { useTranslations } from "next-intl";
import { CircularScore, Icon } from "@devdigest/ui";
import { formatCost, formatDuration } from "@/lib/format";
import { laneStatus, laneTone, type Lane, type LaneTone } from "../../helpers";
import { s } from "./styles";

export function LaneHeader({ lane, tone }: { lane: Lane; tone?: LaneTone }) {
  const t = useTranslations("runs");
  const { run, review } = lane;
  const status = laneStatus(run);
  const score = review?.score ?? run.score;
  const { color, icon } = tone ?? laneTone(run.agent_name, 0);
  const I = Icon[icon];
  return (
    <div style={s.wrap}>
      <span style={s.iconBox(color)} aria-hidden>
        <I size={15} />
      </span>
      <div style={s.text}>
        <span style={s.name}>{run.agent_name ?? t("results.deletedAgent")}</span>
        {status === "running" && <span style={s.status}>{t("results.status.running")}</span>}
        {(status === "failed" || status === "cancelled") && (
          <>
            <span style={s.status}>{t(`results.status.${status}`)}</span>
            {run.error && <span style={s.error}>{run.error}</span>}
          </>
        )}
        <span className="mono" style={s.meta}>
          {t("results.laneMeta", { duration: formatDuration(run.duration_ms), cost: formatCost(run.cost_usd) })}
        </span>
      </div>
      {status === "done" && (score != null ? <CircularScore score={score} size={34} stroke={3} /> : <span style={s.dash}>—</span>)}
    </div>
  );
}
