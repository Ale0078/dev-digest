/* EvalDashboard — /eval: one card per agent with an eval run, plus the newest runs.
   Loading, error with Retry (AC-78) and empty state with an Agents link (AC-77). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { useEvalDashboard } from "@/lib/hooks/eval";
import { AgentCard } from "./AgentCard";
import { RecentRunsTable } from "./RecentRunsTable";
import { s } from "./styles";

export function EvalDashboard() {
  const t = useTranslations("eval");
  const ta = useTranslations("agents");
  const q = useEvalDashboard();
  const data = q.data;
  const empty = !!data && data.agents.length === 0 && data.recent_runs.length === 0;

  return (
    <AppShell crumb={[{ label: ta("list.breadcrumbLab") }, { label: t("dashboard.title") }]}>
      <div style={s.page}>
        <div>
          <h1 style={s.h1}>{t("dashboard.title")}</h1>
          <p style={s.subtitle}>{t("dashboard.subtitle")}</p>
        </div>
        {q.isLoading ? (
          <Skeleton height={160} />
        ) : q.isError ? (
          <ErrorState
            title={t("dashboard.loadFailed")}
            body={q.error instanceof Error ? q.error.message : undefined}
            onRetry={() => q.refetch()}
          />
        ) : empty ? (
          <>
            <EmptyState icon="Gauge" title={t("dashboard.emptyTitle")} body={t("dashboard.emptyBody")} />
            <Link href="/agents" style={s.link}>
              {t("dashboard.emptyLink")}
            </Link>
          </>
        ) : data ? (
          <>
            <section>
              <SectionLabel icon="Cpu">{t("dashboard.agents")}</SectionLabel>
              <div style={s.list}>
                {data.agents.map((a) => (
                  <AgentCard key={a.agent_id} item={a} recentRuns={data.recent_runs} />
                ))}
              </div>
            </section>
            <section>
              <SectionLabel icon="History">{t("dashboard.recentRuns")}</SectionLabel>
              <RecentRunsTable runs={data.recent_runs} />
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
