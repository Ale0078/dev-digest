/* RecentRuns — SPEC-04 AC-51..AC-55: the active repo's recent multi-agent runs, each a link to its
   results page, plus the "New multi-agent run" entry to Configure run. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, Skeleton } from "@devdigest/ui";
import type { MultiRunSummary } from "@devdigest/shared";
import { useMultiRuns } from "@/lib/hooks/multi-run";
import { useActiveRepo } from "@/lib/repo-context";
import { formatRunTime } from "@/lib/eval";
import { configureRunHref, multiRunHref } from "@/lib/multi-run";
import { s } from "./styles";

function statusOf(run: MultiRunSummary): "running" | "failed" | "done" {
  if (run.running_count > 0) return "running";
  return run.failed_count > 0 ? "failed" : "done";
}

export function RecentRuns() {
  const t = useTranslations("runs");
  const router = useRouter();
  const { activeRepo } = useActiveRepo();
  const { data, isLoading, isError } = useMultiRuns(activeRepo?.id);
  const goNew = () => router.push(configureRunHref(null, activeRepo?.id));

  return (
    <div style={s.page}>
      <div style={s.head}>
        <div>
          <h1 style={s.h1}>{t("page.title")}</h1>
          <p style={s.subtitle}>{t("list.subtitle")}</p>
        </div>
        <Button kind="primary" icon="Play" onClick={goNew}>
          {t("list.newRun")}
        </Button>
      </div>
      {isError ? (
        <div role="alert" style={s.error}>
          {t("list.error")}
        </div>
      ) : isLoading ? (
        <div style={{ display: "grid", gap: 10 }} data-testid="recent-runs-skeleton">
          <Skeleton height={48} />
          <Skeleton height={48} />
          <Skeleton height={48} />
        </div>
      ) : !data || data.length === 0 ? (
        <EmptyState
          icon="GitBranch"
          title={t("list.emptyTitle")}
          body={t("list.emptyBody")}
          cta={t("list.newRun")}
          onCta={goNew}
        />
      ) : (
        <ul style={s.list}>
          {data.map((run) => {
            const status = statusOf(run);
            return (
              <li key={run.id}>
                <Link href={multiRunHref(run.id)} style={s.row}>
                  <span style={s.title}>{`#${run.pr_number} · ${run.pr_title}`}</span>
                  <span style={s.meta}>
                    <span>{t("list.agents", { count: run.agent_count })}</span>
                    <span style={s.status(status)}>
                      {status === "failed" ? t("list.status.failed", { count: run.failed_count }) : t(`list.status.${status}`)}
                    </span>
                    <span>{formatRunTime(run.created_at)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
