/* BlastBlock — the brief's blast radius: summary, caller `file:line` entries (each opens the diff),
   affected endpoints/crons; or "unavailable" with the recorded reason. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, SectionLabel } from "@devdigest/ui";
import type { BlastRadius, BriefInput } from "@devdigest/shared";
import { s } from "./styles";

export function BlastBlock({
  blast,
  input,
  onOpen,
}: {
  blast: BlastRadius | undefined;
  /** The inventory entry of kind `blast_radius` (carries the reason when missing or degraded). */
  input: BriefInput | undefined;
  onOpen: (file: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  let body: React.ReactNode;
  if (!blast) {
    body = (
      <p style={s.muted}>
        {input?.reason ? t("blastUnavailable", { reason: input.reason }) : t("blastUnavailableNoReason")}
      </p>
    );
  } else {
    const seen = new Set<string>();
    const callers = blast.downstream
      .flatMap((d) => d.callers)
      .filter((c) => {
        const key = `${c.file}:${c.line}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const endpoints = [...new Set(blast.downstream.flatMap((d) => d.endpoints_affected))];
    const crons = [...new Set(blast.downstream.flatMap((d) => d.crons_affected))];
    body = (
      <>
        <p style={s.muted}>{blast.summary}</p>
        {input?.status === "degraded" && input.reason && <span style={s.hint}>{input.reason}</span>}
        {callers.length === 0 ? (
          <span style={s.hint}>{t("blastNoCallers")}</span>
        ) : (
          <ul className="mono" style={{ ...s.list, gap: 4, fontSize: 12.5 }}>
            {callers.map((c) => (
              <li key={`${c.file}:${c.line}`}>
                <button type="button" style={s.linkBtn} onClick={() => onOpen(c.file, c.line)}>
                  {c.file}:{c.line}
                </button>
              </li>
            ))}
          </ul>
        )}
        {(endpoints.length > 0 || crons.length > 0) && (
          <div className="mono" style={s.chips}>
            {endpoints.map((e) => (
              <Badge key={`e:${e}`} color="var(--info)" bg="var(--info-bg)">
                {e}
              </Badge>
            ))}
            {crons.map((c) => (
              <Badge key={`c:${c}`} color="var(--warn)" bg="var(--warn-bg)">
                {c}
              </Badge>
            ))}
          </div>
        )}
      </>
    );
  }
  return (
    <section>
      <SectionLabel icon="Boxes">{t("block.blast")}</SectionLabel>
      <div style={s.card}>{body}</div>
    </section>
  );
}
