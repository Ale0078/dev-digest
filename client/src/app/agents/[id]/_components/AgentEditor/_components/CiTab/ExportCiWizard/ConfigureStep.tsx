"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { CiPostAs, CiTrigger } from "@devdigest/shared";
import { ALL_TRIGGERS, POST_AS_VALUES, toggleTrigger } from "@/lib/ci";
import { s } from "./styles";

const POST_AS_LABEL: Record<CiPostAs, string> = {
  github_review: "githubReview",
  pr_comment: "prComment",
  none: "none",
};

export function ConfigureStep({
  triggers,
  onTriggers,
  postAs,
  onPostAs,
}: {
  triggers: readonly CiTrigger[];
  onTriggers: (t: CiTrigger[]) => void;
  postAs: CiPostAs;
  onPostAs: (p: CiPostAs) => void;
}) {
  const t = useTranslations("ci");
  return (
    <>
      <div style={s.section}>
        <div style={s.label}>{t("exportWizard.triggerLabel")}</div>
        <div style={s.chips}>
          {ALL_TRIGGERS.map((k) => {
            const on = triggers.includes(k);
            return (
              <button
                key={k}
                type="button"
                role="checkbox"
                aria-checked={on}
                className="mono"
                style={{ ...s.chip, ...(on ? s.chipOn : {}) }}
                onClick={() => onTriggers(toggleTrigger(triggers, k))}
              >
                {on && <Icon.Check size={13} />}
                {t(`exportWizard.triggerNames.${k}`)}
              </button>
            );
          })}
        </div>
        {triggers.length === 0 && (
          <div role="alert" style={s.error}>
            {t("exportWizard.noTrigger")}
          </div>
        )}
      </div>

      <div style={s.section}>
        <div style={s.label}>{t("exportWizard.secretsLabel")}</div>
        <ul style={{ ...s.secrets, listStyle: "none", margin: 0, padding: 0 }}>
          <li style={s.secretRow}>
            <span className="mono" style={{ fontWeight: 600 }}>
              OPENROUTER_API_KEY
            </span>
            <span style={s.hint}>{t("exportWizard.secretOpenrouter")}</span>
          </li>
          <li style={{ ...s.secretRow, borderBottom: "none" }}>
            <span className="mono" style={{ fontWeight: 600 }}>
              GITHUB_TOKEN
            </span>
            <span style={s.hint}>{t("exportWizard.secretGithub")}</span>
          </li>
        </ul>
        <div style={s.hint}>{t("exportWizard.secretNote", { key: "OPENROUTER_API_KEY" })}</div>
      </div>

      <div role="radiogroup" aria-label={t("exportWizard.postResultsLabel")} style={s.section}>
        <div style={s.label}>{t("exportWizard.postResultsLabel")}</div>
        {POST_AS_VALUES.map((v) => (
          <label key={v} style={s.radioRow}>
            <input
              type="radio"
              name="ci-post-as"
              value={v}
              checked={postAs === v}
              onChange={() => onPostAs(v)}
            />
            {t(`exportWizard.postAs.${POST_AS_LABEL[v]}`)}
            {v === "github_review" && (
              <Badge color="var(--accent)" bg="var(--accent-bg)">
                {t("exportWizard.recommended")}
              </Badge>
            )}
          </label>
        ))}
      </div>

      <div style={s.callout}>
        <strong>{t("exportWizard.blockMergeTitle")}.</strong> {t("exportWizard.blockMergeDesc")}
      </div>
    </>
  );
}
