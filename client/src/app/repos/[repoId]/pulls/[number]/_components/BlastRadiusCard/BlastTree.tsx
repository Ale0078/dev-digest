/* BlastTree — one expandable row per changed symbol (server order = rank order),
   callers as file:line links pinned to the indexed sha, then endpoint and cron chips. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import type { BlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { isCapped } from "./helpers";
import { s } from "./styles";

interface Props {
  blast: BlastRadius;
  repoFullName: string | null;
  headSha: string;
}

export function BlastTree({ blast, repoFullName, headSha }: Props) {
  const t = useTranslations("blast");
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(blast.downstream.slice(0, 1).map((d) => d.symbol)),
  );
  const toggle = (symbol: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(symbol)) next.add(symbol);
      return next;
    });

  if (blast.changed_symbols.length === 0) return <p style={s.muted}>{t("noSymbols")}</p>;
  if (blast.downstream.length === 0)
    return <p style={s.muted}>{t("noDownstream", { count: blast.changed_symbols.length })}</p>;

  const sha = blast.indexed_sha ?? headSha;
  return (
    <div style={s.tree}>
      {blast.downstream.map((d) => {
        const open = expanded.has(d.symbol);
        const Chevron = Icon[open ? "ChevronDown" : "ChevronRight"];
        const count = d.callers.length;
        const capped = isCapped(count, blast.limits.max_callers_per_symbol);
        return (
          <div key={d.symbol}>
            <button
              type="button"
              style={s.symbolBtn}
              aria-expanded={open}
              aria-label={`${open ? t("collapse", { symbol: d.symbol }) : t("expand", { symbol: d.symbol })}`}
              onClick={() => toggle(d.symbol)}
            >
              <Chevron size={14} />
              <span style={s.symbolName}>{d.symbol}</span>
              <span style={s.count}>
                {capped ? t("callerCountCapped", { count }) : t("callerCount", { count })}
              </span>
            </button>
            {open && (
              <ul style={s.callers}>
                {d.callers.map((c) => {
                  const label = `${c.file}:${c.line}`;
                  return (
                    <li key={`${c.file}:${c.line}:${c.name}`} style={s.callerRow}>
                      <span aria-hidden>↳</span>
                      {repoFullName ? (
                        <MonoLink href={githubBlobUrl(repoFullName, sha, c.file, c.line)}>{label}</MonoLink>
                      ) : (
                        <span className="mono">{label}</span>
                      )}
                      <span style={s.callerName}>{c.name}</span>
                      <span style={s.chips}>
                        {c.endpoints.map((e) => (
                          <Badge key={`e:${e}`} icon="Globe" mono color="var(--accent-text)" bg="var(--accent-bg)">
                            {e}
                          </Badge>
                        ))}
                        {c.crons.map((k) => (
                          <Badge key={`k:${k}`} icon="Clock" mono color="var(--warn)" bg="var(--warn-bg)">
                            {k}
                          </Badge>
                        ))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
