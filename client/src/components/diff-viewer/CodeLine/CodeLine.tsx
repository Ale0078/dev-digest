/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, and an inline composer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { type Line } from "../helpers";
import { topSeverity, type DiffFindingApi } from "../findings";
import { s, lineRowFor, lineSignFor } from "../styles";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  commenting,
  findings = [],
  findingApi,
  focused = false,
  focusRef,
}: {
  ln: Line;
  path: string;
  threads: CommentThread[];
  commenting?: DiffCommentApi;
  /** Findings anchored to this line (start line on the new side). */
  findings?: FindingRecord[];
  findingApi?: DiffFindingApi;
  /** Deep-link target line: highlighted and marked `data-focused`. */
  focused?: boolean;
  focusRef?: React.Ref<HTMLDivElement>;
}) {
  const t = useTranslations("prReview");
  const [hover, setHover] = React.useState(false);
  const [composing, setComposing] = React.useState(false);

  if (ln.kind === "hunk") {
    return (
      <div className="mono" style={s.hunk}>
        {ln.text}
      </div>
    );
  }

  const sign = ln.kind === "add" ? "+" : ln.kind === "del" ? "−" : "";
  const target = commenting?.canComment ? commentTargetFor(ln) : null;
  const showAdd = hover && !!target && !composing;
  const top = findings.length > 0 ? topSeverity(findings) : null;
  const sevColor = top && top in SEV ? SEV[top as keyof typeof SEV].c : null;
  const showSevWord = top === "CRITICAL" || top === "WARNING" || top === "SUGGESTION";

  return (
    <div
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        ref={focusRef}
        data-focused={focused ? "true" : undefined}
        style={sevColor ? { ...lineRowFor(ln.kind, focused), boxShadow: `inset 3px 0 0 ${sevColor}` } : lineRowFor(ln.kind, focused)}
      >
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title="Add a comment on this line"
              aria-label="Add a comment on this line"
              onClick={() => setComposing(true)}
              style={cs.addBtn}
            >
              +
            </button>
          )}
          {ln.newNo ?? ln.oldNo ?? ""}
        </span>
        <span className="mono" style={lineSignFor(ln.kind)}>
          {sign}
        </span>
        <span className="mono" style={s.lineText}>
          {ln.text || " "}
        </span>
        {showSevWord && sevColor && (
          <span style={{ ...s.sevWord, color: sevColor }}>{t(`smartDiff.severityLine.${top}`)}</span>
        )}
      </div>

      {findingApi && findingApi.show && findings.length > 0 && (
        <div style={cs.thread}>
          {findings.map((f) => (
            <React.Fragment key={f.id}>{findingApi.renderFinding(f)}</React.Fragment>
          ))}
        </div>
      )}

      {commenting &&
        commenting.showComments &&
        threads.map((th) => (
          <CommentThreadView key={th.rootId} thread={th} commenting={commenting} path={path} />
        ))}

      {commenting && composing && target && (
        <InlineComposer
          commenting={commenting}
          path={path}
          line={target.line}
          side={target.side}
          onClose={() => setComposing(false)}
        />
      )}
    </div>
  );
}
