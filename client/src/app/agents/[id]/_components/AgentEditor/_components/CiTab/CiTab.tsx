/* CiTab — the agent's CI deployment: installations, "Fail CI on", Refresh, the agent's
   CI run history, and the Export to CI wizard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { CiRefreshBar } from "@/components/ci/CiRefreshBar/CiRefreshBar";
import { CiRunsTable } from "@/components/ci/CiRunsTable/CiRunsTable";
import { CI_TAB_PAGE_SIZE } from "@/lib/ci";
import { useAgentCi, useRefreshCi } from "@/lib/hooks/ci";
import { ExportCiWizard, type WizardInitial } from "./ExportCiWizard/ExportCiWizard";
import { FailOnField } from "./FailOnField";
import { InstallationRow } from "./InstallationRow";
import { s } from "./styles";

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci");
  const [page, setPage] = React.useState(1);
  const q = useAgentCi(agent.id, page);
  const refresh = useRefreshCi();
  const [wizard, setWizard] = React.useState<{ initial: WizardInitial | null } | null>(null);
  // The button that opened the wizard; focus returns to it when the wizard closes (AC-50).
  const opener = React.useRef<HTMLElement | null>(null);

  const open = (e: React.MouseEvent<HTMLElement>, initial: WizardInitial | null) => {
    opener.current = e.currentTarget;
    setWizard({ initial });
  };
  const close = () => {
    setWizard(null);
    opener.current?.focus();
  };

  const data = q.data;
  const installations = data?.installations ?? [];

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("ciTab.heading")}</h2>
        {data && (
          <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
            {t("ciTab.activeIn", { count: installations.length })}
          </Badge>
        )}
        <span style={s.spacer} />
        <Button kind="primary" size="sm" icon="Plus" onClick={(e) => open(e, null)}>
          {t("ciTab.addToCi")}
        </Button>
      </div>
      <div style={s.muted}>{t("ciTab.subtitle")}</div>
      <div style={s.forkNote}>{t("ciTab.forkNote")}</div>

      <CiRefreshBar
        lastSyncedAt={data?.runs.last_synced_at}
        pending={refresh.isPending}
        error={refresh.error}
        onRefresh={() => refresh.mutate()}
      />

      <FailOnField agent={agent} installationCount={installations.length} />

      {q.isLoading ? (
        <Skeleton height={120} />
      ) : q.isError ? (
        <ErrorState title={t("ciTab.loadFailed")} body={q.error instanceof Error ? q.error.message : undefined} onRetry={() => q.refetch()} />
      ) : (
        <>
          {installations.length === 0 ? (
            <div style={s.empty}>
              <span>{t("ciTab.empty")}</span>
              <Button kind="primary" icon="Upload" onClick={(e) => open(e, null)}>
                {t("ciTab.exportToCi")}
              </Button>
            </div>
          ) : (
            <div style={s.list}>
              {installations.map((inst) => (
                <InstallationRow
                  key={inst.id}
                  inst={inst}
                  onUpdate={(e) =>
                    open(e, { repo: inst.repo, triggers: inst.triggers, postAs: inst.post_as })
                  }
                />
              ))}
              <button type="button" style={s.addRepo} onClick={(e) => open(e, null)}>
                <Icon.Plus size={14} />
                {t("ciTab.addRepository")}
              </button>
            </div>
          )}
          <div style={s.historyHead}>
            <h3 style={s.h3}>{t("ciTab.history")}</h3>
          </div>
          <CiRunsTable
            runs={data?.runs.items ?? []}
            showAgent={false}
            pageSize={CI_TAB_PAGE_SIZE}
            page={page}
            hasNext={data?.runs.has_next ?? false}
            onPage={setPage}
            loading={false}
            empty={<div style={s.muted}>{t("ciTab.historyEmpty")}</div>}
          />
        </>
      )}

      {wizard && (
        <ExportCiWizard
          agent={agent}
          installedRepos={data?.installations.map((i) => i.repo) ?? []}
          otherAgents={data?.taken_repos ?? []}
          initial={wizard.initial}
          onClose={close}
        />
      )}
    </div>
  );
}
