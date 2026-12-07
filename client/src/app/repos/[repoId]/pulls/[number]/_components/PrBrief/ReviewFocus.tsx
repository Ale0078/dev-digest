/* ReviewFocus — "read these first": ordered `file:line — reason` items, each a native button
   that opens Files changed at that file and line. Reasons are rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { ReviewFocusItem } from "@devdigest/shared";
import { s } from "./styles";

export function ReviewFocus({
  items,
  onOpen,
}: {
  items: ReviewFocusItem[];
  onOpen: (file: string, line: number | null) => void;
}) {
  const t = useTranslations("brief");
  return (
    <section style={s.card}>
      <div style={s.inline}>
        <Icon.ListChecks size={14} style={{ color: "var(--text-muted)" }} />
        <h3 style={s.colTitle}>{t("block.focus")}</h3>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {items.length}
        </Badge>
      </div>
      {items.length === 0 ? (
        <span style={s.hint}>{t("noFocus")}</span>
      ) : (
        <ol style={{ ...s.list, paddingLeft: 0 }}>
          {items.map((it, i) => (
            <li key={i}>
              <button type="button" style={s.focusItemBtn} onClick={() => onOpen(it.file, it.line)}>
                <span className="mono" style={s.focusRef}>
                  {it.file}:{it.line}
                </span>
                <span>{` — ${it.reason}`}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
