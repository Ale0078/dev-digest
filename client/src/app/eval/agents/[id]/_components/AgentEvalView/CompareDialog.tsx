/* CompareDialog — older vs newer run: four metric tiles ("old → new ▲ +4pt"), each run's
   model / prompt version / dataset version, and a line diff of the two system prompts.
   Prompts are rendered as plain text (AC-24). Portaled to <body> like the other eval modals. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, Modal, SectionLabel } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { MetricTile } from "@/components/eval/MetricTile";
import { EVAL_METRICS } from "@/components/eval/metric-meta";
import { formatCost } from "@/lib/format";
import { deltaDir, deltaPt, formatPct } from "@/lib/eval";
import { lineDiff } from "@/lib/line-diff";
import { DIFF_LABEL, DIFF_MARK, costDelta, orderRuns, promptChanged } from "./helpers";
import { s } from "./styles";

const LINE_STYLE = {
  same: {},
  add: { background: "var(--code-add)", color: "var(--code-add-text)" },
  del: { background: "var(--code-del)", color: "var(--code-del-text)" },
} as const;

export function CompareDialog({ a, b, onClose }: { a: EvalRun; b: EvalRun; onClose: () => void }) {
  const t = useTranslations("eval");
  const [older, newer] = orderRuns(a, b);
  const diff = React.useMemo(
    () => lineDiff(older.config.system_prompt, newer.config.system_prompt),
    [older, newer],
  );
  const cost = costDelta(older.cost_usd, newer.cost_usd);

  // Portaled to <body>: the Modal renders inline and would inherit a muted ancestor.
  if (typeof document === "undefined") return null;
  return createPortal(
    <Modal
      width={900}
      title={t("compare.title", { from: older.prompt_version, to: newer.prompt_version })}
      subtitle={t("compare.subtitle", { cases: newer.metrics.cases_total })}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("compare.close")}
          </Button>
        </div>
      }
    >
      <div style={s.modalBody}>
        <div style={s.tiles}>
          {EVAL_METRICS.map((m) => {
            const text = deltaPt(newer.metrics[m.field], older.metrics[m.field]);
            return (
              <div key={m.field} role="group" aria-label={t(`metrics.${m.key}`)} style={{ display: "flex" }}>
                <MetricTile
                  label={t(`metrics.${m.key}`)}
                  from={formatPct(older.metrics[m.field])}
                  value={formatPct(newer.metrics[m.field])}
                  color={m.color}
                  delta={text ? { text, dir: deltaDir(newer.metrics[m.field], older.metrics[m.field]) } : null}
                />
              </div>
            );
          })}
          <div role="group" aria-label={t("compare.cost")} style={{ display: "flex" }}>
            <MetricTile
              label={t("compare.cost")}
              from={formatCost(older.cost_usd)}
              value={formatCost(newer.cost_usd)}
              delta={cost ? { text: cost, dir: "flat" } : null}
            />
          </div>
        </div>

        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th} />
              <th style={s.th}>{t("compare.older")}</th>
              <th style={s.th}>{t("compare.newer")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={s.td}>{t("compare.model")}</td>
              <td style={s.td}>{older.model}</td>
              <td style={s.td}>{newer.model}</td>
            </tr>
            <tr>
              <td style={s.td}>{t("compare.promptVersion")}</td>
              <td style={s.td}>v{older.prompt_version}</td>
              <td style={s.td}>v{newer.prompt_version}</td>
            </tr>
            <tr>
              <td style={s.td}>{t("compare.datasetVersion")}</td>
              <td style={s.td}>v{older.dataset_version}</td>
              <td style={s.td}>v{newer.dataset_version}</td>
            </tr>
          </tbody>
        </table>

        <div>
          <SectionLabel icon="FileText">{t("compare.promptDiff")}</SectionLabel>
          <div style={{ display: "flex", gap: 14, fontSize: 12.5, color: "var(--text-secondary)", marginTop: -6, marginBottom: 10 }}>
            <span style={s.legendItem}>
              <span aria-hidden style={{ ...s.legendDot, background: "var(--code-del-text)" }} />
              {t("compare.legendOld", { version: older.prompt_version })}
            </span>
            <span style={s.legendItem}>
              <span aria-hidden style={{ ...s.legendDot, background: "var(--code-add-text)" }} />
              {t("compare.legendNew", { version: newer.prompt_version })}
            </span>
          </div>
          {!promptChanged(diff) && <div style={s.muted}>{t("compare.noPromptChange")}</div>}
          <div className="mono" style={s.diff}>
            {diff.map((l, i) => (
              <div key={i} style={{ ...s.diffLine, ...LINE_STYLE[l.kind] }}>
                <span aria-label={t(`compare.${DIFF_LABEL[l.kind]}`)}>{DIFF_MARK[l.kind]}</span>
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
