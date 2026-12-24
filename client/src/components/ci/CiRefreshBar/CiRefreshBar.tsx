/* CiRefreshBar — Refresh button, "Last synced <time>" and the refresh error (AC-72, AC-73).
   Shared by the CI Runs page and the agent's CI tab; stored runs stay visible below it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { formatRelative } from "@/lib/ci";
import { formatRunTime } from "@/lib/eval";

const barStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" };
const mutedStyle: React.CSSProperties = { fontSize: 12.5, color: "var(--text-muted)" };
const errorStyle: React.CSSProperties = { fontSize: 13, color: "var(--crit)" };

export function CiRefreshBar({
  lastSyncedAt,
  pending,
  error,
  onRefresh,
}: {
  lastSyncedAt: string | null | undefined;
  pending: boolean;
  error: Error | null;
  onRefresh: () => void;
}) {
  const t = useTranslations("ci");
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={barStyle}>
        <Button kind="secondary" size="sm" icon="RefreshCw" loading={pending} onClick={onRefresh}>
          {pending ? t("runs.refreshing") : t("runs.refresh")}
        </Button>
        <span style={mutedStyle} title={lastSyncedAt ? formatRunTime(lastSyncedAt) : undefined}>
          {lastSyncedAt ? t("runs.lastSynced", { time: formatRelative(lastSyncedAt) }) : t("runs.neverSynced")}
        </span>
      </div>
      {error && (
        <div role="alert" style={errorStyle}>
          {t("runs.refreshFailed", { message: error.message })}
        </div>
      )}
    </div>
  );
}
