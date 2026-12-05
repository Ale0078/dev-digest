/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { partitionFindings, type DiffFindingApi, type DiffFocus } from "../findings";
import { s, chevronFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";
import { UnplacedFindings } from "../UnplacedFindings";

const NO_FINDINGS: FindingRecord[] = [];

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/** Findings anchored to a parsed line (new side only). */
function findingsForLine(ln: Line, matched: Map<string, FindingRecord[]>): FindingRecord[] {
  if (matched.size === 0) return NO_FINDINGS;
  const out: FindingRecord[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

export function FileCard({
  file,
  commenting,
  findingApi,
  fileFindings = NO_FINDINGS,
  focus,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findingApi?: DiffFindingApi;
  /** This file's findings (from the latest review per agent). */
  fileFindings?: FindingRecord[];
  /** Set when this file is the deep-link target. */
  focus?: DiffFocus;
}) {
  const t = useTranslations("shell");
  const tp = useTranslations("prReview");
  const focused = focus != null;
  // A focused file starts open even when it is large (auto-collapsed otherwise).
  const [open, setOpen] = React.useState(
    focused || (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  // Index of the target line on the new side (deleted lines have no new-side number).
  const targetIdx = React.useMemo(
    () => (focus?.line == null ? -1 : lines.findIndex((ln) => ln.kind !== "hunk" && ln.newNo === focus.line)),
    [lines, focus?.line],
  );
  const headerRef = React.useRef<HTMLDivElement>(null);
  const lineRef = React.useRef<HTMLDivElement>(null);
  // The only effect: sync the scroll position with the DOM — line when found, else the header.
  React.useEffect(() => {
    if (!focused) return;
    const line = lineRef.current;
    if (line) line.scrollIntoView({ block: "center" });
    else headerRef.current?.scrollIntoView({ block: "start" });
  }, [focused, focus?.file, focus?.line, targetIdx]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, lines]);

  const { matched: matchedFindings, unplaced } = React.useMemo(() => {
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionFindings(fileFindings, renderedKeys);
  }, [fileFindings, lines]);

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={focused ? { ...s.fileCard, ...s.fileCardFocused } : s.fileCard}>
      <div
        ref={headerRef}
        data-focused={focused ? "true" : undefined}
        onClick={() => setOpen((o) => !o)}
        style={s.fileHeader}
      >
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {fileFindings.length > 0 && (
          <span
            role="img"
            aria-label={tp("smartDiff.hasFindings")}
            style={{ ...s.findingDot, background: SEV.CRITICAL.c }}
          />
        )}
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {focus?.lineNotice && (
            <div role="status" style={s.focusNotice}>
              {focus.lineNotice}
            </div>
          )}
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={i}
                ln={ln}
                path={file.path}
                threads={threadsForLine(ln, matched)}
                commenting={commenting}
                findings={findingsForLine(ln, matchedFindings)}
                findingApi={findingApi}
                focused={i === targetIdx}
                focusRef={i === targetIdx ? lineRef : undefined}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
          {findingApi && findingApi.show && (
            <UnplacedFindings findings={unplaced} renderFinding={findingApi.renderFinding} />
          )}
        </div>
      )}
    </div>
  );
}
