/* PriorPrs — collapsible "Prior PRs touching these files" (GitHub-backed, degrades gracefully). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import { usePriorPrs } from "@/lib/hooks/blast";
import { githubPrUrl } from "@/lib/github-urls";
import { shortDate } from "./helpers";
import { s } from "./styles";

export function PriorPrs({ prId, repoFullName }: { prId: string | null; repoFullName: string | null }) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState(false);
  const { data } = usePriorPrs(prId);
  if (!data) return null;
  const Chevron = Icon[open ? "ChevronDown" : "ChevronRight"];
  return (
    <div style={s.prior}>
      <button type="button" style={s.priorToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Chevron size={14} />
        <Icon.History size={14} />
        {t("prior.title")}
        <Badge>{data.history.length}</Badge>
      </button>
      {open &&
        (data.unavailable_reason ? (
          <p style={s.muted}>{t(`prior.unavailable.${data.unavailable_reason}`)}</p>
        ) : data.history.length === 0 ? (
          <p style={s.muted}>{t("prior.empty")}</p>
        ) : (
          <ul style={s.priorList}>
            {data.history.map((h) => {
              const label = t("prior.item", { number: h.pr_number, title: h.title });
              return (
                <li key={h.pr_number}>
                  {repoFullName ? (
                    <MonoLink href={githubPrUrl(repoFullName, h.pr_number)}>{label}</MonoLink>
                  ) : (
                    <span className="mono">{label}</span>
                  )}
                  <div style={s.priorMeta}>
                    {t("prior.meta", { author: h.author, date: shortDate(h.merged_at) })} ·{" "}
                    {t("prior.overlap", { count: h.files_overlap.length })}
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}
