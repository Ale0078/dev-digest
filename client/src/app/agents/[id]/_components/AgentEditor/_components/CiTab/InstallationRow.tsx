/* InstallationRow — one repository the agent is exported to: repository, target, install date,
   export PR link, the latest ingested run and the repository's last refresh error. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { AgentCiOverview } from "@devdigest/shared";
import { STATUS_COLORS, VERDICT_COLORS, safeHref, statusKey } from "@/components/ci/CiRunsTable/helpers";
import { formatDate, formatRelative } from "@/lib/ci";
import { formatRunTime } from "@/lib/eval";

export type InstallationItem = AgentCiOverview["installations"][number];

const row: React.CSSProperties = {
  display: "grid",
  gap: 6,
  padding: "12px 16px",
  border: "1px solid var(--border)",
  borderRadius: 8,
  background: "var(--bg-elevated)",
};
const line: React.CSSProperties = { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" };
const link: React.CSSProperties = { color: "var(--accent)", textDecoration: "none", fontSize: 12.5 };
const muted: React.CSSProperties = { fontSize: 12.5, color: "var(--text-muted)" };

export function InstallationRow({
  inst,
  onUpdate,
}: {
  inst: InstallationItem;
  onUpdate: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const t = useTranslations("ci");
  const run = inst.latest_run;
  const prHref = safeHref(inst.pr_url);
  const key = run ? statusKey(run) : null;
  return (
    <div style={row}>
      <div style={line}>
        <Icon.GitBranch size={16} style={{ color: "var(--text-muted)" }} />
        <span className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
          {inst.repo}
        </span>
        <Badge mono>{t("exportWizard.targets.gha")}</Badge>
        <span style={muted}>{t("ciTab.installedOn", { date: formatDate(inst.installed_at) })}</span>
        {prHref && (
          <a href={prHref} target="_blank" rel="noopener noreferrer" style={link}>
            {t("ciTab.exportPr")}
          </a>
        )}
        <span style={{ flex: 1 }} />
        {run && key ? (
          <>
            <Badge color={STATUS_COLORS[key].color} bg={STATUS_COLORS[key].bg} dot>
              {t(`runs.status.${key}`)}
            </Badge>
            {run.verdict && (
              <Badge color={VERDICT_COLORS[run.verdict].color} bg={VERDICT_COLORS[run.verdict].bg}>
                {t(`runs.verdict.${run.verdict}`)}
              </Badge>
            )}
            <span style={muted} title={formatRunTime(run.ran_at)}>
              {formatRelative(run.ran_at)}
            </span>
          </>
        ) : (
          <span style={muted}>{t("ciTab.noRuns")}</span>
        )}
        <Button kind="secondary" size="sm" icon="RefreshCw" onClick={onUpdate}>
          {t("ciTab.updateConfig")}
        </Button>
      </div>
      {inst.last_error && (
        <div role="alert" style={{ fontSize: 12.5, color: "var(--crit)" }}>
          {inst.last_error.code === "github_actions_forbidden" ? t("ciTab.actionsForbidden") : inst.last_error.message}
        </div>
      )}
    </div>
  );
}
