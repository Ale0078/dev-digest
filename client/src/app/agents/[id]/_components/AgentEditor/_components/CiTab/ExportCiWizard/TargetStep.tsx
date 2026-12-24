"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, FormField, SelectInput } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import { repoAction } from "./helpers";
import { s } from "./styles";

const OTHER_TARGETS = ["circle", "jenkins", "cli"] as const;

export function TargetStep({
  repos,
  reposLoading,
  repo,
  onRepo,
  openrouterOk,
  installedRepos,
  otherAgentNames,
}: {
  repos: readonly Repo[];
  reposLoading: boolean;
  repo: string;
  onRepo: (repo: string) => void;
  openrouterOk: boolean;
  /** Repositories this agent is already installed in: they read "Update", the others "Install". */
  installedRepos: readonly string[];
  /** Other agents installed in the selected repository (null = deleted agent); information only. */
  otherAgentNames: readonly (string | null)[];
}) {
  const t = useTranslations("ci");
  const options = [
    { value: "", label: reposLoading ? t("exportWizard.reposLoading") : t("exportWizard.repoPlaceholder") },
    ...repos.map((r) => ({
      value: r.full_name,
      label: t(
        repoAction(r.full_name, installedRepos) === "update"
          ? "exportWizard.repoOptionUpdate"
          : "exportWizard.repoOptionInstall",
        { repo: r.full_name },
      ),
    })),
  ];
  return (
    <>
      <div role="radiogroup" aria-label={t("exportWizard.targetGroup")} style={s.targets}>
        <button type="button" role="radio" aria-checked="true" style={{ ...s.card, ...s.cardOn }}>
          <span style={s.cardHead}>
            {t("exportWizard.targets.gha")}
            <Badge color="var(--accent)" bg="var(--accent-bg)">
              {t("exportWizard.recommended")}
            </Badge>
          </span>
          <span style={s.cardDesc}>{t("exportWizard.targets.ghaDesc")}</span>
        </button>
        {OTHER_TARGETS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked="false" disabled style={{ ...s.card, ...s.cardOff }}>
            <span style={s.cardHead}>
              {t(`exportWizard.targets.${k}`)}
              <Badge>{t("exportWizard.comingSoon")}</Badge>
            </span>
            <span style={s.cardDesc}>{t(`exportWizard.targets.${k}Desc`)}</span>
          </button>
        ))}
      </div>
      <FormField label={t("exportWizard.repoLabel")} hint={t("exportWizard.repoHint")}>
        <div role="group" aria-label={t("exportWizard.repoLabel")}>
          <SelectInput value={repo} onChange={onRepo} options={options} />
        </div>
        {!reposLoading && repos.length === 0 && <div style={s.hint}>{t("exportWizard.noRepos")}</div>}
      </FormField>
      {!openrouterOk && (
        <div role="alert" style={s.error}>
          {t("exportWizard.openrouterOnly")}
        </div>
      )}
      {otherAgentNames.length > 0 && (
        <div role="status" style={s.hint}>
          {t("exportWizard.otherAgents", {
            repo,
            agents: otherAgentNames.map((n) => n ?? t("exportWizard.anotherAgent")).join(", "),
          })}
        </div>
      )}
    </>
  );
}
