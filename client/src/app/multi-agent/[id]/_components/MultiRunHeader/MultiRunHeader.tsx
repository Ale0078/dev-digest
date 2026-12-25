/* MultiRunHeader — title, view switch, PR line and fan-out totals of one multi-run. */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { formatCost, formatDuration } from "@/lib/format";
import { configureRunHref } from "@/lib/multi-run";
import { s } from "./styles";

export type ViewMode = "columns" | "tabs";

export function MultiRunHeader({
  prId,
  repoId,
  prNumber,
  prTitle,
  laneCount,
  durationMs,
  costUsd,
  mode,
  onModeChange,
}: {
  prId: string;
  repoId?: string;
  prNumber?: number | null;
  prTitle?: string | null;
  laneCount: number;
  durationMs: number | null;
  costUsd: number | null;
  mode: ViewMode;
  onModeChange: (m: ViewMode) => void;
}) {
  const t = useTranslations("runs");
  return (
    <header style={s.wrap}>
      <div style={s.top}>
        <Link href={configureRunHref(prId, repoId)} style={s.configure}>
          <Icon.Settings size={14} aria-hidden />
          {t("results.configureRun")}
        </Link>
        <h1 style={s.h1}>{t("page.title")}</h1>
        <span style={s.subtitle}>{t("page.subtitle", { count: laneCount })}</span>
        <div style={s.views}>
          {(["columns", "tabs"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} style={s.view(mode === m)} onClick={() => onModeChange(m)}>
              {t(`page.view.${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div style={s.prRow}>
        {prNumber != null && (
          <div style={s.pr}>
            <span className="mono" style={s.prNumber}>
              #{prNumber}
            </span>
            <span style={s.prTitle}>{prTitle}</span>
          </div>
        )}
        <div style={s.meta}>
          <Icon.Cpu size={14} style={{ color: "var(--accent)" }} aria-hidden />
          <span>{t("page.meta", { count: laneCount, duration: formatDuration(durationMs), cost: formatCost(costUsd) })}</span>
        </div>
      </div>
    </header>
  );
}
