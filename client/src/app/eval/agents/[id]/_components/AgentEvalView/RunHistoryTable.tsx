/* RunHistoryTable — the agent's runs, newest first. Row checkboxes pick runs to
   compare; Compare is enabled with exactly two selected (AC-65). Selection is local state. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { formatPct, formatRunTime } from "@/lib/eval";
import { s } from "./styles";

export function RunHistoryTable({
  runs,
  onCompare,
  onOpen,
}: {
  runs: EvalRun[];
  onCompare: (a: EvalRun, b: EvalRun) => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("eval");
  const [picked, setPicked] = React.useState<string[]>([]);
  const sorted = React.useMemo(() => [...runs].sort((a, b) => (a.started_at < b.started_at ? 1 : -1)), [runs]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pair = picked.length === 2 ? sorted.filter((r) => picked.includes(r.id)) : [];
  const cols = ["time", "status", "model", "version", "dataset", "recall", "precision", "grounding", "passed", "cost"] as const;

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={s.bar}>
        <h2 style={s.h2}>{t("agentEval.history")}</h2>
        <span style={{ flex: 1 }} />
        <Button
          kind="secondary"
          size="sm"
          disabled={pair.length !== 2}
          onClick={() => pair[0] && pair[1] && onCompare(pair[0], pair[1])}
        >
          {t("agentEval.compare")}
        </Button>
      </div>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th} />
            {cols.map((c) => (
              <th key={c} style={s.th}>
                {t(`agentEval.table.${c}`)}
              </th>
            ))}
            <th style={s.th} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id}>
              <td style={s.td}>
                <input
                  type="checkbox"
                  checked={picked.includes(r.id)}
                  onChange={() => toggle(r.id)}
                  aria-label={t("agentEval.selectRun", { when: formatRunTime(r.started_at) })}
                />
              </td>
              <td style={s.td}>{formatRunTime(r.started_at)}</td>
              <td style={s.td}>{t(`runStatus.${r.status}`)}</td>
              <td style={s.td}>{r.model}</td>
              <td style={s.td}>v{r.prompt_version}</td>
              <td style={s.td}>v{r.dataset_version}</td>
              <td style={s.td}>{formatPct(r.metrics.recall)}</td>
              <td style={s.td}>{formatPct(r.metrics.precision)}</td>
              <td style={s.td}>{formatPct(r.metrics.grounding_pass_rate)}</td>
              <td style={s.td}>
                {r.metrics.cases_passed}/{r.metrics.cases_total}
                {r.status === "partial" && (
                  <div style={s.muted}>
                    {t("agentEval.scored", { scored: r.metrics.cases_scored, total: r.metrics.cases_total })}
                  </div>
                )}
              </td>
              <td style={s.td}>{formatCost(r.cost_usd)}</td>
              <td style={s.td}>
                <Button kind="ghost" size="sm" onClick={() => onOpen(r.id)}>
                  {t("agentEval.openRun")}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
