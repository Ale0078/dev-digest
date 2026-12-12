/* LastRunFooter — how this case did in the latest done run of the agent: a coloured box with
   the result in words ("Last run passed"), then "expected N, got M" and the case cost. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { caseRunResult, latestDone, sortNewestFirst } from "@/lib/eval";
import { formatCost } from "@/lib/format";
import { useAgentEvalRuns, useEvalRun } from "@/lib/hooks/eval";
import { s } from "./styles";

const LOOK = {
  passed: { icon: "CheckCircle", color: "var(--ok)", bg: "var(--ok-bg)", key: "lastRunPassed" },
  failed: { icon: "XCircle", color: "var(--crit)", bg: "var(--crit-bg)", key: "lastRunFailed" },
  error: { icon: "AlertTriangle", color: "var(--warn)", bg: "var(--warn-bg)", key: "lastRunError" },
} as const;

export function LastRunFooter({ agentId, caseId }: { agentId: string; caseId: string }) {
  const t = useTranslations("eval");
  const runs = useAgentEvalRuns(agentId);
  const latest = latestDone(sortNewestFirst(runs.data?.runs));
  const record = useEvalRun(latest?.id);
  const result = caseRunResult(record.data, caseId);

  if (!result) {
    return <div style={{ ...s.lastRun, color: "var(--text-muted)" }}>{t("caseEditor.neverRun")}</div>;
  }
  const look = LOOK[result.status];
  const Mark = Icon[look.icon];
  return (
    <div style={{ ...s.lastRun, background: look.bg, borderColor: look.color }}>
      <Mark size={16} style={{ color: look.color }} aria-hidden />
      <strong>{t(`caseEditor.${look.key}`)}</strong>
      <span style={{ color: "var(--text-secondary)" }}>
        {` · ${t("evalsTab.expectedGot", { expected: result.expected, got: result.got })}`}
        {result.cost_usd != null && ` · ${formatCost(result.cost_usd)}`}
      </span>
    </div>
  );
}
