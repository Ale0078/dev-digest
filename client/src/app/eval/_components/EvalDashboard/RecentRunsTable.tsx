/* RecentRunsTable — the newest eval runs of the workspace, at most 20 (AC-75), with inline
   metric bars. The status word sits under the run time. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { MetricBar } from "@/components/eval/MetricBar";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { RECENT_RUNS_SHOWN, formatRunTime } from "@/lib/eval";
import { s } from "./styles";

export function RecentRunsTable({ runs }: { runs: EvalRun[] }) {
  const t = useTranslations("eval");
  return (
    <div style={s.tableCard}>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th}>{t("dashboard.table.agent")}</th>
            <th style={s.th}>{t("dashboard.table.time")}</th>
            <th style={s.th}>{t("dashboard.table.version")}</th>
            {EVAL_METRICS.map((m) => (
              <th key={m.key} style={s.th}>
                {t(`dashboard.table.${m.key}`)}
              </th>
            ))}
            <th style={s.th}>{t("dashboard.table.passed")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.slice(0, RECENT_RUNS_SHOWN).map((r) => (
            <tr key={r.id}>
              <td style={{ ...s.td, fontWeight: 600 }}>{r.agent_name}</td>
              <td style={s.td}>
                <div className="mono" style={s.mono}>
                  {formatRunTime(r.started_at)}
                </div>
                <div style={s.muted}>{t(`runStatus.${r.status}`)}</div>
              </td>
              <td className="mono" style={{ ...s.td, ...s.mono, color: "var(--accent)" }}>
                v{r.prompt_version}
              </td>
              {EVAL_METRICS.map((m) => (
                <td key={m.key} style={s.td}>
                  <MetricBar value={r.metrics[m.field]} color={m.color} />
                </td>
              ))}
              <td style={{ ...s.td, fontWeight: 600 }}>
                {r.metrics.cases_passed}/{r.metrics.cases_total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
