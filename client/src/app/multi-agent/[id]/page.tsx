/* Multi-Agent Review results (/multi-agent/[id]) — thin page: loads one multi-run and its lanes,
   then composes the header, Columns or Tabs view and the Disagreements table. */
"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RunTraceDrawer } from "@/components/run-trace";
import { usePullDetail } from "@/lib/hooks";
import { useMultiRun, useMultiRunLanes } from "@/lib/hooks/multi-run";
import { useActiveRepo } from "@/lib/repo-context";
import { fanOutTotal, multiRunHref } from "@/lib/multi-run";
import { toLanes } from "./helpers";
import { MultiRunHeader, type ViewMode } from "./_components/MultiRunHeader";
import { AgentColumns } from "./_components/AgentColumns";
import { AgentTabs } from "./_components/AgentTabs";
import { Disagreements } from "./_components/Disagreements";

const NO_RUNS: string[] = [];

export default function MultiRunResultsPage() {
  const t = useTranslations("runs");
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { repos } = useActiveRepo();
  const [mode, setMode] = React.useState<ViewMode>("columns");

  const { data: multi, isLoading: multiLoading, isError } = useMultiRun(id);
  const prId = multi?.pr_id ?? null;
  // The PR's own repo (not the stored active one): /multi-agent has no :repoId path segment.
  const repo = repos.find((r) => r.id === multi?.repo_id);
  const { data: pr } = usePullDetail(prId);
  const { lanes: laneRuns, reviews, isLoading: lanesLoading } = useMultiRunLanes(prId, multi?.run_ids ?? NO_RUNS);
  const lanes = React.useMemo(() => toLanes(laneRuns, reviews), [laneRuns, reviews]);
  const total = fanOutTotal(laneRuns);

  const traceId = search.get("trace");
  const traceLane = lanes.find((l) => l.run.run_id === traceId);
  const openTrace = (runId: string) => router.replace(`${multiRunHref(id)}?trace=${encodeURIComponent(runId)}`);
  const closeTrace = () => router.replace(multiRunHref(id));

  const crumb = [{ label: t("page.crumb"), href: "/multi-agent" }, ...(pr ? [{ label: `#${pr.number}` }] : [])];

  if (isError || (!multiLoading && !multi)) {
    return (
      <AppShell crumb={[{ label: t("page.crumb"), href: "/multi-agent" }]}>
        <EmptyState icon="GitBranch" title={t("results.notFound")} body={<Link href="/multi-agent">{t("results.notFoundCta")}</Link>} />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={{ padding: "24px 32px 44px", display: "grid", gap: 22 }}>
        {multiLoading || !multi ? (
          <Skeleton height={48} />
        ) : (
          <>
            <MultiRunHeader
              prId={multi.pr_id}
              repoId={multi.repo_id}
              prNumber={pr?.number}
              prTitle={pr?.title}
              laneCount={lanes.length}
              durationMs={total.durationMs}
              costUsd={total.costUsd}
              mode={mode}
              onModeChange={setMode}
            />
            {lanesLoading ? (
              <Skeleton height={120} />
            ) : mode === "columns" ? (
              <AgentColumns lanes={lanes} onViewTrace={openTrace} />
            ) : (
              <AgentTabs lanes={lanes} prId={multi.pr_id} repoFullName={repo?.full_name} headSha={pr?.head_sha} onViewTrace={openTrace} />
            )}
            {!lanesLoading && <Disagreements lanes={lanes} />}
          </>
        )}
      </div>
      {traceId && !lanesLoading && (
        <RunTraceDrawer
          key={traceId}
          runId={traceId}
          agentName={traceLane?.run.agent_name ?? null}
          prNumber={pr?.number ?? null}
          findings={traceLane?.findings ?? []}
          running={traceLane?.run.status === "running"}
          onClose={closeTrace}
        />
      )}
    </AppShell>
  );
}
