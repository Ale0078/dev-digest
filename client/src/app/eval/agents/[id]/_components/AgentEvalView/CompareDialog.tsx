/* CompareDialog — older vs newer run: metrics with the newer-minus-older change,
   each run's model / prompt version / dataset version, and a line diff of the two
   system prompts. Prompts are rendered as plain text (AC-24). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { deltaPt, formatPct } from "@/lib/eval";
import { lineDiff } from "@/lib/line-diff";
import { DIFF_LABEL, DIFF_MARK, orderRuns, promptChanged } from "./helpers";
import { s } from "./styles";

const RATIOS = [
  ["recall", "recall"],
  ["precision", "precision"],
  ["grounding_pass_rate", "grounding"],
] as const;

export function CompareDialog({ a, b, onClose }: { a: EvalRun; b: EvalRun; onClose: () => void }) {
  const t = useTranslations("eval");
  const [older, newer] = orderRuns(a, b);
  const diff = React.useMemo(
    () => lineDiff(older.config.system_prompt, newer.config.system_prompt),
    [older, newer],
  );
  const costDelta =
    older.cost_usd == null || newer.cost_usd == null ? "—" : formatCost(Math.abs(newer.cost_usd - older.cost_usd));
  const costSign = older.cost_usd == null || newer.cost_usd == null ? "" : newer.cost_usd >= older.cost_usd ? "+" : "−";

  return (
    <Modal
      width={820}
      title={t("compare.title")}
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
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th}>{t("compare.metric")}</th>
              <th style={s.th}>{t("compare.older")}</th>
              <th style={s.th}>{t("compare.newer")}</th>
              <th style={s.th}>{t("compare.delta")}</th>
            </tr>
          </thead>
          <tbody>
            {RATIOS.map(([field, key]) => (
              <tr key={field}>
                <td style={s.td}>{t(`metrics.${key}`)}</td>
                <td style={s.td}>{formatPct(older.metrics[field])}</td>
                <td style={s.td}>{formatPct(newer.metrics[field])}</td>
                <td style={s.td}>{deltaPt(newer.metrics[field], older.metrics[field]) ?? "—"}</td>
              </tr>
            ))}
            <tr>
              <td style={s.td}>{t("compare.cost")}</td>
              <td style={s.td}>{formatCost(older.cost_usd)}</td>
              <td style={s.td}>{formatCost(newer.cost_usd)}</td>
              <td style={s.td}>{costDelta === "—" ? "—" : `${costSign}${costDelta}`}</td>
            </tr>
            <tr>
              <td style={s.td}>{t("compare.model")}</td>
              <td style={s.td}>{older.model}</td>
              <td style={s.td}>{newer.model}</td>
              <td style={s.td} />
            </tr>
            <tr>
              <td style={s.td}>{t("compare.promptVersion")}</td>
              <td style={s.td}>v{older.prompt_version}</td>
              <td style={s.td}>v{newer.prompt_version}</td>
              <td style={s.td} />
            </tr>
            <tr>
              <td style={s.td}>{t("compare.datasetVersion")}</td>
              <td style={s.td}>v{older.dataset_version}</td>
              <td style={s.td}>v{newer.dataset_version}</td>
              <td style={s.td} />
            </tr>
          </tbody>
        </table>

        <h3 style={s.h2}>{t("compare.promptDiff")}</h3>
        {!promptChanged(diff) && <div style={s.muted}>{t("compare.noPromptChange")}</div>}
        <div className="mono" style={s.diff}>
          {diff.map((l, i) => (
            <div key={i} style={s.diffLine}>
              <span aria-label={t(`compare.${DIFF_LABEL[l.kind]}`)}>{DIFF_MARK[l.kind]}</span>
              <span>{l.text}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
