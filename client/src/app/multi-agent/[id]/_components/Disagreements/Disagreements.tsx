/* Disagreements — where the agents of a multi-run flag the same location differently. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV, Toggle, type Severity } from "@devdigest/ui";
import type { Lane } from "../../helpers";
import { groupFindings, isConflict, type Cell } from "./helpers";
import { s } from "./styles";

export function Disagreements({ lanes }: { lanes: Lane[] }) {
  const t = useTranslations("runs");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const groups = React.useMemo(() => groupFindings(lanes), [lanes]);
  const shown = onlyConflicts ? groups.filter(isConflict) : groups;

  const verdict = (c: Cell): { label: string; color: string; strong: boolean } => {
    if (c.state === "flagged") {
      const sev = SEV[c.severity as Severity];
      return { label: c.severity ?? "", color: sev?.c ?? "var(--text-secondary)", strong: true };
    }
    if (c.state === "did_not_flag") return { label: t("conflicts.didNotFlag"), color: "var(--text-muted)", strong: false };
    if (c.state === "did_not_run") return { label: t("conflicts.didNotRun"), color: "var(--text-muted)", strong: false };
    return { label: t("conflicts.running"), color: "var(--text-muted)", strong: false };
  };

  return (
    <section style={s.wrap}>
      <div style={s.head}>
        <Icon.Activity size={14} style={{ color: "var(--text-muted)" }} aria-hidden />
        <h2 style={s.h2}>{t("conflicts.title")}</h2>
        <div role="group" aria-label={t("conflicts.onlyConflicts")} style={s.toggle}>
          <span>{t("conflicts.onlyConflicts")}</span>
          <Toggle on={onlyConflicts} onChange={setOnlyConflicts} size={16} />
        </div>
      </div>
      {onlyConflicts && shown.length === 0 ? (
        <div style={s.muted}>{t("conflicts.empty")}</div>
      ) : (
        shown.map((g) => (
          <article key={`${g.file}:${g.start}`} style={s.group}>
            <h3 style={s.groupHead}>
              <Icon.Code size={13} style={{ color: "var(--text-muted)", flexShrink: 0 }} aria-hidden />
              <span className="mono" style={s.loc}>
                {g.file}:{g.start === g.end ? g.start : `${g.start}-${g.end}`}
              </span>{" "}
              <span style={s.groupTitle}>{g.title}</span>
            </h3>
            <div style={s.cells(g.cells.length)}>
              {g.cells.map((c, i) => {
                const v = verdict(c);
                return (
                  <div key={c.runId} style={s.cell(i > 0)}>
                    <div style={s.agent}>{c.agentName ?? t("results.deletedAgent")}</div>
                    <div style={s.verdict(v.strong)}>
                      <span style={s.dot(v.color)} aria-hidden />
                      <span>{v.label}</span>
                    </div>
                    {c.state === "flagged" && <div style={s.desc}>{c.title}</div>}
                  </div>
                );
              })}
            </div>
          </article>
        ))
      )}
    </section>
  );
}
