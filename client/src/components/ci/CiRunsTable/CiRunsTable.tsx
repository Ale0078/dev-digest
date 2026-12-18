/* CiRunsTable — shared table of CI runs (CI Runs page: with the agent column; agent CI tab:
   without it). Data and callbacks arrive through props; it owns no domain hooks. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { CiRunListItem } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { formatRunTime } from "@/lib/eval";
import { formatDurationMs } from "@/lib/ci";
import { STATUS_COLORS, VERDICT_COLORS, safeHref, statusKey } from "./helpers";
import { s } from "./styles";

export interface CiRunsTableProps {
  runs: readonly CiRunListItem[];
  /** Show the agent column (CI Runs page); the agent's CI tab hides it. */
  showAgent: boolean;
  pageSize: number;
  page: number;
  hasNext: boolean;
  onPage: (page: number) => void;
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  /** Rendered instead of the table when there are no runs. */
  empty?: React.ReactNode;
}

export function CiRunsTable({
  runs,
  showAgent,
  pageSize,
  page,
  hasNext,
  onPage,
  loading = false,
  error = null,
  onRetry,
  empty,
}: CiRunsTableProps) {
  const t = useTranslations("ci");

  if (loading) {
    return (
      <div role="status" aria-label={t("runs.loading")} style={s.card}>
        <div style={s.skeleton}>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} height={18} />
          ))}
        </div>
      </div>
    );
  }
  if (error) {
    return <ErrorState title={t("runs.loadFailed")} body={error.message} onRetry={onRetry} />;
  }
  if (runs.length === 0 && empty) return <>{empty}</>;

  const none = t("runs.none");
  return (
    <div style={s.wrap}>
      <div style={s.card}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th}>{t("runs.table.timestamp")}</th>
              <th style={s.th}>{t("runs.table.pullRequest")}</th>
              <th style={s.th}>{t("runs.table.repository")}</th>
              {showAgent && <th style={s.th}>{t("runs.table.agent")}</th>}
              <th style={s.th}>{t("runs.table.verdict")}</th>
              <th style={s.th}>{t("runs.table.findings")}</th>
              <th style={s.th}>{t("runs.table.cost")}</th>
              <th style={s.th}>{t("runs.table.duration")}</th>
              <th style={s.th}>{t("runs.table.status")}</th>
              <th style={s.th}>{t("runs.table.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {runs.slice(0, pageSize).map((r) => {
              const key = statusKey(r);
              const prHref = safeHref(r.pr_url);
              const actionsHref = safeHref(r.actions_url);
              return (
                <tr key={r.id}>
                  <td className="mono" style={{ ...s.td, ...s.mono }}>
                    {formatRunTime(r.ran_at)}
                  </td>
                  <td className="mono" style={{ ...s.td, ...s.mono }}>
                    {r.pr_number == null ? (
                      none
                    ) : prHref ? (
                      <a href={prHref} target="_blank" rel="noopener noreferrer" style={s.link}>
                        #{r.pr_number}
                      </a>
                    ) : (
                      `#${r.pr_number}`
                    )}
                  </td>
                  <td className="mono" style={{ ...s.td, ...s.mono }}>
                    {r.repo}
                  </td>
                  {showAgent && <td style={s.td}>{r.agent_name ?? t("runs.deletedAgent")}</td>}
                  <td style={s.td}>
                    {r.verdict ? (
                      <Badge color={VERDICT_COLORS[r.verdict].color} bg={VERDICT_COLORS[r.verdict].bg}>
                        {t(`runs.verdict.${r.verdict}`)}
                      </Badge>
                    ) : (
                      none
                    )}
                  </td>
                  <td style={s.td}>{r.findings_count ?? none}</td>
                  <td className="mono" style={{ ...s.td, ...s.mono }}>
                    {r.cost_usd == null ? none : formatCost(r.cost_usd)}
                  </td>
                  <td className="mono" style={{ ...s.td, ...s.mono }}>
                    {r.duration_ms == null ? none : formatDurationMs(r.duration_ms)}
                  </td>
                  <td style={s.td}>
                    <Badge color={STATUS_COLORS[key].color} bg={STATUS_COLORS[key].bg} dot>
                      {t(`runs.status.${key}`)}
                    </Badge>
                    {r.status === "failed" && r.error && <div style={s.muted}>{r.error}</div>}
                  </td>
                  <td style={s.td}>
                    {actionsHref ? (
                      <a
                        href={actionsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t("runs.viewTitle", { id: String(r.github_run_id) })}
                        style={s.link}
                      >
                        {t("runs.view")}
                      </a>
                    ) : (
                      none
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(page > 1 || hasNext) && (
        <div style={s.pager}>
          <Button kind="secondary" size="sm" icon="ChevronLeft" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            {t("runs.pagination.previous")}
          </Button>
          <span style={s.pageLabel}>{t("runs.pagination.page", { page })}</span>
          <Button kind="secondary" size="sm" iconRight="ChevronRight" disabled={!hasNext} onClick={() => onPage(page + 1)}>
            {t("runs.pagination.next")}
          </Button>
        </div>
      )}
    </div>
  );
}
