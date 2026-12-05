/* BlastStats — the four server-computed counts (never recounted on the client). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { BlastStats as Stats } from "@devdigest/shared";
import { s } from "./styles";

const ITEMS: { key: keyof Stats; icon: IconName }[] = [
  { key: "symbols", icon: "Code" },
  { key: "callers", icon: "CornerDownRight" },
  { key: "endpoints", icon: "Globe" },
  { key: "crons", icon: "Clock" },
];

export function BlastStats({ stats }: { stats: Stats }) {
  const t = useTranslations("blast");
  return (
    <div style={s.statsRow}>
      {ITEMS.map(({ key, icon }) => {
        const I = Icon[icon];
        return (
          <div key={key} style={s.stat}>
            <I size={16} style={{ color: "var(--text-muted)" }} />
            <span style={s.statNum}>{stats[key]}</span>
            <span style={s.statLabel}>{t(`stat.${key}`, { count: stats[key] })}</span>
          </div>
        );
      })}
    </div>
  );
}
