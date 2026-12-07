/* DocList — documents grouped by folder; the selected one is highlighted. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import { DocTypeBadge } from "@/components/project-context";
import { groupByFolder, nameOf } from "@/lib/project-context";
import type { SpecFile } from "@/lib/types";
import { s } from "./styles";

export function DocList({
  files,
  selected,
  onSelect,
}: {
  files: SpecFile[];
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const t = useTranslations("context");
  return (
    <div style={s.list}>
      {groupByFolder(files).map((g) => (
        <section key={g.folder} aria-label={g.folder || "/"}>
          <h3 className="mono" style={s.folder}>
            {g.folder || "/"}
          </h3>
          {g.files.map((f) => (
            <button
              key={f.path}
              type="button"
              aria-pressed={f.path === selected}
              onClick={() => onSelect(f.path)}
              style={s.item(f.path === selected)}
            >
              <span style={s.itemName}>{nameOf(f.path)}</span>
              <DocTypeBadge type={f.type} />
              {f.readable === false && <Badge color="var(--warn)" bg="var(--warn-bg)">{t("attach.notReadable")}</Badge>}
              {f.tokens != null && (
                <span className="tnum" style={s.muted}>
                  {t("attach.tokens", { count: f.tokens })}
                </span>
              )}
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
