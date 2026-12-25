/* FindingsPanel — severity counters/filter + hide-low-confidence + j/k navigation + FindingCard list,
   wiring the accept/dismiss action hook (A2). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle, EmptyState } from "@devdigest/ui";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card/FindingCard";
import type { EvalOwner } from "@/components/finding-card/EvalCaseFromFindingDialog/helpers";
import { useFindingAction } from "../../../../../../../lib/hooks/reviews";
import { COUNTED_SEVERITIES, KEY_TO_ACTION } from "./constants";
import { severityCounts, visibleFindings } from "./helpers";
import { s, sevChip } from "./styles";

export function FindingsPanel({
  findings,
  prId,
  repoFullName,
  headSha,
  evalOwner,
}: {
  findings: FindingRecord[];
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
  evalOwner?: EvalOwner | null;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const [hideLow, setHideLow] = React.useState(false);
  const [sevFilter, setSevFilter] = React.useState<Severity | null>(null);
  const [focusIdx, setFocusIdx] = React.useState(0);

  // Counters follow the confidence toggle so they always match the unfiltered list.
  const counts = React.useMemo(() => severityCounts(visibleFindings(findings, hideLow)), [findings, hideLow]);
  const shown = React.useMemo(
    () => visibleFindings(findings, hideLow, sevFilter),
    [findings, hideLow, sevFilter],
  );
  const toggleSeverity = (sev: Severity) => {
    setSevFilter((cur) => (cur === sev ? null : sev));
    setFocusIdx(0);
  };

  // j/k navigation + a/d shortcuts on the focused finding (keyboard).
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, shown.length - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key] && shown[focusIdx]) {
        action.mutate({ findingId: shown[focusIdx]!.id, action: KEY_TO_ACTION[e.key]!, prId });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shown, focusIdx, action, prId]);

  return (
    <div>
      <div style={s.toolbar}>
        <div role="group" aria-label={t("panel.severityFilter")} style={s.sevGroup}>
          {/* Empty levels are hidden, except the active one so the filter can always be cleared. */}
          {COUNTED_SEVERITIES.filter((sev) => counts[sev] > 0 || sev === sevFilter).map((sev) => (
            <button
              key={sev}
              type="button"
              aria-pressed={sevFilter === sev}
              onClick={() => toggleSeverity(sev)}
              style={sevChip(sev, sevFilter === null ? "idle" : sevFilter === sev ? "active" : "muted")}
            >
              {t(`panel.severityCount.${sev}`, { count: counts[sev] })}
            </button>
          ))}
        </div>
        <div style={s.toggleGroup}>
          {t("panel.hideLowConfidence")}
          <Toggle on={hideLow} onChange={setHideLow} size={16} />
        </div>
      </div>

      <div style={s.list}>
        {shown.length === 0 ? (
          <EmptyState icon="Filter" title={t("panel.noMatchTitle")} body={t("panel.noMatchBody")} />
        ) : (
          shown.map((f, i) => (
            <FindingCard
              key={f.id}
              f={f}
              focused={i === focusIdx}
              defaultExpanded={i === 0}
              pending={action.isPending}
              repoFullName={repoFullName}
              headSha={headSha}
              evalOwner={evalOwner}
              onAction={(act) => action.mutate({ findingId: f.id, action: act, prId })}
            />
          ))
        )}
      </div>
    </div>
  );
}
