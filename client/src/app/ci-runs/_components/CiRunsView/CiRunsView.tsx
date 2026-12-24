/* CiRunsView — /ci-runs: every CI run of the workspace, newest first (50 per page), with
   Refresh + "Last synced" (AC-72, AC-73), the empty state (AC-79), loading (AC-81) and
   error with Retry (AC-82). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { CiRefreshBar } from "@/components/ci/CiRefreshBar/CiRefreshBar";
import { CiRunsTable } from "@/components/ci/CiRunsTable/CiRunsTable";
import { CI_RUNS_PAGE_SIZE } from "@/lib/ci";
import { useCiRuns, useRefreshCi } from "@/lib/hooks/ci";
import { s } from "./styles";

export function CiRunsView() {
  const t = useTranslations("ci");
  const ta = useTranslations("agents");
  const [page, setPage] = React.useState(1);
  const q = useCiRuns(page);
  const refresh = useRefreshCi();
  const data = q.data;

  const empty = (
    <div style={s.empty}>
      <EmptyState icon="Workflow" title={t("runs.emptyTitle")} body={t("runs.emptyBody")} />
      <Link href="/agents" style={s.link}>
        {t("runs.emptyLink")}
      </Link>
    </div>
  );

  return (
    <AppShell crumb={[{ label: ta("list.breadcrumbLab") }, { label: t("runs.title") }]}>
      <div style={s.page}>
        <div style={s.head}>
          <div style={s.titleBox}>
            <h1 style={s.h1}>{t("runs.title")}</h1>
            <p style={s.subtitle}>{t("runs.subtitle")}</p>
          </div>
          <CiRefreshBar
            lastSyncedAt={data?.last_synced_at}
            pending={refresh.isPending}
            error={refresh.error}
            onRefresh={() => refresh.mutate()}
          />
        </div>
        <CiRunsTable
          runs={data?.items ?? []}
          showAgent
          pageSize={CI_RUNS_PAGE_SIZE}
          page={page}
          hasNext={data?.has_next ?? false}
          onPage={setPage}
          loading={q.isLoading}
          error={q.isError ? q.error : null}
          onRetry={() => q.refetch()}
          empty={page === 1 ? empty : undefined}
        />
      </div>
    </AppShell>
  );
}
