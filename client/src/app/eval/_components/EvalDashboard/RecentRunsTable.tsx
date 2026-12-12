/* RecentRunsTable — the newest eval runs of the workspace, at most 20 (AC-75). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { RECENT_RUNS_SHOWN, formatPct, formatRunTime } from "@/lib/eval";
import { s } from "./styles";

export function RecentRunsTable({ runs }: { runs: EvalRun[] }) {
  const t = useTranslations("eval");
  const cols = ["agent", "time", "version", "status", "recall", "precision", "grounding", "passed"] as const;
  return (
    <table style={s.table}>
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c} style={s.th}>
              {t(`dashboard.table.${c}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {runs.slice(0, RECENT_RUNS_SHOWN).map((r) => (
          <tr key={r.id}>
            <td style={s.td}>{r.agent_name}</td>
            <td style={s.td}>{formatRunTime(r.started_at)}</td>
            <td style={s.td}>v{r.prompt_version}</td>
            <td style={s.td}>{t(`runStatus.${r.status}`)}</td>
            <td style={s.td}>{formatPct(r.metrics.recall)}</td>
            <td style={s.td}>{formatPct(r.metrics.precision)}</td>
            <td style={s.td}>{formatPct(r.metrics.grounding_pass_rate)}</td>
            <td style={s.td}>
              {r.metrics.cases_passed}/{r.metrics.cases_total}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
