/* RunHistoryTable — the agent's runs, newest first. Row checkboxes pick runs to
   compare; Compare is enabled with exactly two selected (AC-65). Selection is local state. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, SectionLabel } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { MetricBar } from "@/components/eval/MetricBar";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { formatCost } from "@/lib/format";
import { formatRunTime, sortNewestFirst } from "@/lib/eval";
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
  const sorted = React.useMemo(() => sortNewestFirst(runs), [runs]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pair = picked.length === 2 ? sorted.filter((r) => picked.includes(r.id)) : [];

  return (
    <div>
      <SectionLabel
        icon="History"
        right={
          <Button
            kind="primary"
            size="sm"
            icon="GitBranch"
            disabled={pair.length !== 2}
            onClick={() => pair[0] && pair[1] && onCompare(pair[0], pair[1])}
          >
            {t("agentEval.compare")}
          </Button>
        }
      >
        <span style={s.barLabel}>
          {t("agentEval.history")}
          {picked.length > 0 && (
            <span style={{ ...s.muted, textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>
              {t("agentEval.selected", { count: picked.length })}
            </span>
          )}
        </span>
      </SectionLabel>
      <div style={s.tableCard}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th} />
              <th style={s.th}>{t("agentEval.table.time")}</th>
              <th style={s.th}>{t("agentEval.table.version")}</th>
              {EVAL_METRICS.map((m) => (
                <th key={m.key} style={s.th}>
                  {t(`agentEval.table.${m.key}`)}
                </th>
              ))}
              <th style={s.th}>{t("agentEval.table.passed")}</th>
              <th style={s.th}>{t("agentEval.table.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const when = formatRunTime(r.started_at);
              return (
                <tr key={r.id}>
                  <td style={s.td}>
                    <input
                      type="checkbox"
                      checked={picked.includes(r.id)}
                      onChange={() => toggle(r.id)}
                      aria-label={t("agentEval.selectRun", { when })}
                      style={{ accentColor: "var(--accent)" }}
                    />
                  </td>
                  <td style={s.td}>
                    <div className="mono" style={{ fontSize: 12.5 }}>
                      {when}
                    </div>
                    <div style={s.muted}>
                      {t("agentEval.runMeta", {
                        status: t(`runStatus.${r.status}`),
                        model: r.model,
                        dataset: r.dataset_version,
                      })}
                      {r.status === "partial" && (
                        <>
                          {" · "}
                          <span>
                            {t("agentEval.scored", { scored: r.metrics.cases_scored, total: r.metrics.cases_total })}
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td style={s.td}>
                    <Button
                      kind="tertiary"
                      size="sm"
                      aria-label={t("agentEval.openRun", { version: r.prompt_version })}
                      onClick={() => onOpen(r.id)}
                      style={{ color: "var(--accent)" }}
                    >
                      v{r.prompt_version}
                    </Button>
                  </td>
                  {EVAL_METRICS.map((m) => (
                    <td key={m.key} style={s.td}>
                      <MetricBar value={r.metrics[m.field]} color={m.color} />
                    </td>
                  ))}
                  <td style={{ ...s.td, fontWeight: 600 }}>
                    {r.metrics.cases_passed}/{r.metrics.cases_total}
                  </td>
                  <td className="mono" style={{ ...s.td, fontSize: 12.5 }}>
                    {formatCost(r.cost_usd)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
