/* InputsUsed — collapsible inventory of what the brief call saw: kind, reference, status, reason. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { BriefInput } from "@devdigest/shared";
import { s } from "./styles";

const statusColor = (status: BriefInput["status"]) =>
  status === "used" ? "var(--ok)" : status === "missing" ? "var(--crit)" : "var(--warn)";

export function InputsUsed({ inputs }: { inputs: BriefInput[] }) {
  const t = useTranslations("brief");
  const [open, setOpen] = React.useState(false);
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ ...s.linkBtn, display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)" }}
      >
        {open ? <Icon.ChevronDown size={13} /> : <Icon.ChevronRight size={13} />}
        {t("inputsToggle", { count: inputs.length })}
      </button>
      {open &&
        (inputs.length === 0 ? (
          <span style={s.hint}>{t("inputsEmpty")}</span>
        ) : (
          <ul style={{ ...s.list, gap: 4 }}>
            {inputs.map((i, idx) => (
              <li key={idx} style={s.inputRow}>
                <span style={s.inputStatus(statusColor(i.status))}>{t(`inputStatus.${i.status}`)}</span>
                <span>{t(`inputKind.${i.kind}`)}</span>
                {/* Text only: refs come from the PR body and project documents. */}
                <span className="mono" style={{ wordBreak: "break-all" }}>
                  {i.ref}
                </span>
                {i.reason && <span style={s.hint}>— {i.reason}</span>}
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
