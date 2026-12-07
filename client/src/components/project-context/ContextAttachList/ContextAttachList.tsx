/* ContextAttachList — the document list of an agent's / skill's Context tab.
   Props only (no data hooks): attached rows first in saved order, handle-only
   drag, Move up/down buttons, attach checkbox, Preview, a filter field, and the
   DocPreviewDrawer. Reordering acts on the full list, even while filtered. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { SpecFile } from "@/lib/types";
import { filterByPath, type SelRow } from "@/lib/project-context";
import { DocPreviewDrawer } from "../DocPreviewDrawer";
import { ContextRow } from "./ContextRow";
import { s } from "./styles";

export interface ContextAttachListProps {
  rows: SelRow[];
  files: SpecFile[];
  /** Active repo id; null = no repo, only the saved paths are shown. */
  repoId: string | null;
  onToggle: (path: string) => void;
  onMove: (from: string, to: string) => void;
  onStep: (path: string, delta: -1 | 1) => void;
  onRemove: (path: string) => void;
}

export function ContextAttachList({ rows, files, repoId, onToggle, onMove, onStep, onRemove }: ContextAttachListProps) {
  const t = useTranslations("context");
  const [filter, setFilter] = React.useState("");
  const [dragPath, setDragPath] = React.useState<string | null>(null);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const visible = filterByPath(rows, filter);

  return (
    <div>
      {!repoId && <p style={s.hint}>{t("attach.noRepo")}</p>}
      <div style={s.filter}>
        <Icon.Filter size={13} style={{ color: "var(--text-muted)" }} />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t("attach.filter")}
          aria-label={t("attach.filter")}
          style={s.filterInput}
        />
      </div>
      {rows.length === 0 ? (
        <p style={s.hint}>{t("attach.empty")}</p>
      ) : visible.length === 0 ? (
        <p style={s.hint}>{t("attach.noMatch")}</p>
      ) : (
        <ul style={s.list}>
          {visible.map((r) => (
            <ContextRow
              key={r.path}
              row={r}
              file={byPath.get(r.path)}
              repoActive={!!repoId}
              dragging={dragPath === r.path}
              onToggle={() => onToggle(r.path)}
              onStep={(d) => onStep(r.path, d)}
              onPreview={() => setPreviewPath(r.path)}
              onRemove={() => onRemove(r.path)}
              onDragStart={() => setDragPath(r.path)}
              onDrop={() => {
                if (dragPath) onMove(dragPath, r.path);
                setDragPath(null);
              }}
              onDragEnd={() => setDragPath(null)}
            />
          ))}
        </ul>
      )}
      {previewPath && repoId && <DocPreviewDrawer repoId={repoId} path={previewPath} onClose={() => setPreviewPath(null)} />}
    </div>
  );
}
