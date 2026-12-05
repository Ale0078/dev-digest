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
  return (
    <div style={s.prior}>
      <div style={s.priorBox}>
        <button type="button" style={s.priorToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon.History size={16} style={{ color: "var(--text-muted)" }} />
          <span>{t("prior.title")}</span>
          <Badge>{data.history.length}</Badge>
          <span style={s.spacer} />
          {/* No ChevronUp icon exists in @devdigest/ui: flip ChevronDown when open. */}
          <Icon.ChevronDown size={16} style={s.priorChevron(open)} />
        </button>
        {open &&
          (data.unavailable_reason ? (
            <p style={s.priorBody}>{t(`prior.unavailable.${data.unavailable_reason}`)}</p>
          ) : data.history.length === 0 ? (
            <p style={s.priorBody}>{t("prior.empty")}</p>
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
    </div>
  );
}
