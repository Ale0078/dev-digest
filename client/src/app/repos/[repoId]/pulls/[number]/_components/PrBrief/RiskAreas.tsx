/* RiskAreas — the brief's risks: severity icon (colour) + severity word, title, references,
   and an expandable explanation. All model text is rendered as JSX text, never as Markdown/HTML. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SectionLabel } from "@devdigest/ui";
import type { Risk } from "@devdigest/shared";
import { SEVERITY_META } from "./constants";
import { parseRiskRef } from "./helpers";
import { s } from "./styles";

function RiskItem({ risk, onOpen }: { risk: Risk; onOpen: (file: string, line: number | null) => void }) {
  const t = useTranslations("brief");
  const [open, setOpen] = React.useState(false);
  const meta = SEVERITY_META[risk.severity];
  const SevIcon = Icon[meta.icon];
  return (
    <li style={s.risk} data-severity={risk.severity}>
      <div style={s.riskHead}>
        <span style={s.riskSeverity(meta.color)}>
          <SevIcon size={14} aria-hidden />
          {t(`severity.${risk.severity}`)}
        </span>
        <span style={s.riskTitle}>{risk.title}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t(open ? "hideDetails" : "showDetails", { title: risk.title })}
          onClick={() => setOpen((o) => !o)}
          style={s.iconBtn}
        >
          {open ? <Icon.ChevronDown size={14} /> : <Icon.ChevronRight size={14} />}
        </button>
      </div>
      <div className="mono" style={s.riskRefs}>
        {risk.file_refs.map((ref, i) => {
          const { path, line } = parseRiskRef(ref);
          return (
            <button key={i} type="button" style={s.linkBtn} onClick={() => onOpen(path, line)}>
              {ref}
            </button>
          );
        })}
      </div>
      {open && <p style={s.explanation}>{risk.explanation}</p>}
    </li>
  );
}

export function RiskAreas({
  risks,
  onOpen,
}: {
  risks: Risk[];
  onOpen: (file: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  return (
    <section>
      <SectionLabel icon="AlertTriangle">{t("block.risks")}</SectionLabel>
      <div style={s.card}>
        {risks.length === 0 ? (
          <span style={s.hint}>{t("noRisks")}</span>
        ) : (
          <ul style={s.list}>
            {risks.map((r, i) => (
              <RiskItem key={i} risk={r} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
