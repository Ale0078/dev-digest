/* ContextRow — one document row of a Context tab: drag handle, attach checkbox,
   name + folder, type, badges, token count, Move up/down, Preview, Remove (missing). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { SpecFile } from "@/lib/types";
import { DOC_MAX_TOKENS, folderOf, nameOf, type SelRow } from "@/lib/project-context";
import { DocTypeBadge } from "../DocTypeBadge";
import { s } from "./styles";

export interface ContextRowProps {
  row: SelRow;
  /** The document in the repo's list; undefined when the path is not in it. */
  file: SpecFile | undefined;
  /** False without an active repo: no list to compare with, so nothing is "missing". */
  repoActive: boolean;
  dragging: boolean;
  onToggle: () => void;
  onStep: (delta: -1 | 1) => void;
  onPreview: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export function ContextRow(p: ContextRowProps) {
  const t = useTranslations("context");
  const { row, file } = p;
  const name = nameOf(row.path);
  const folder = folderOf(row.path);
  const missing = p.repoActive && !file;
  const unreadable = !!file && file.readable === false;
  // An attached row stays uncheckable so a not-readable document can still be detached.
  const checkDisabled = unreadable && !row.checked;
  return (
    <li
      data-testid={`context-row-${row.path}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        p.onDrop();
      }}
      onDragEnd={p.onDragEnd}
      style={s.row(p.dragging, unreadable || missing)}
    >
      {/* Only the grip is draggable: a draggable row swallows clicks on the checkbox. */}
      <span
        aria-hidden="true"
        draggable
        data-testid={`context-drag-${row.path}`}
        onDragStart={(e) => {
          p.onDragStart();
          e.dataTransfer?.setData("text/plain", row.path);
        }}
        style={s.handle}
      >
        <GripVertical size={14} />
      </span>
      <input
        type="checkbox"
        checked={row.checked}
        disabled={checkDisabled}
        onChange={p.onToggle}
        aria-label={t("attach.attach", { path: row.path })}
        style={s.check}
      />
      <div style={s.text}>
        <span style={s.name}>{name}</span>
        {folder && (
          <span className="mono" style={s.folder}>
            {folder}
          </span>
        )}
      </div>
      {file && <DocTypeBadge type={file.type} />}
      {unreadable && <Badge color="var(--warn)" bg="var(--warn-bg)">{t("attach.notReadable")}</Badge>}
      {missing && <Badge color="var(--crit)" bg="var(--crit-bg)">{t("attach.missing")}</Badge>}
      {file && (file.tokens ?? 0) > DOC_MAX_TOKENS && (
        <Badge color="var(--warn)" bg="var(--warn-bg)">
          {t("attach.truncated", { max: DOC_MAX_TOKENS.toLocaleString("en-US") })}
        </Badge>
      )}
      {file?.tokens != null && (
        <span className="tnum" style={s.tokens}>
          {t("attach.tokens", { count: file.tokens })}
        </span>
      )}
      <div style={s.actions}>
        <button type="button" aria-label={t("attach.moveUp", { name })} title={t("attach.moveUp", { name })} onClick={() => p.onStep(-1)} style={s.iconBtn}>
          <ArrowUp size={13} />
        </button>
        <button type="button" aria-label={t("attach.moveDown", { name })} title={t("attach.moveDown", { name })} onClick={() => p.onStep(1)} style={s.iconBtn}>
          <ArrowDown size={13} />
        </button>
        {!missing && p.repoActive && (
          <button type="button" aria-label={t("attach.previewLabel", { path: row.path })} onClick={p.onPreview} style={s.textBtn}>
            {t("attach.preview")}
          </button>
        )}
        {missing && (
          <button type="button" aria-label={t("attach.removeLabel", { path: row.path })} onClick={p.onRemove} style={s.textBtn}>
            {t("attach.remove")}
          </button>
        )}
      </div>
    </li>
  );
}
