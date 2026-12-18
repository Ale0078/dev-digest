/* DiffView — a stored unified diff with per-line colour. Each line is one text node, so
   untrusted diff text is never split or parsed as markup (AC-24). */
"use client";

import React from "react";
import { diffLineKind, type DiffLineKind } from "./helpers";
import { s } from "./styles";

const LINE_STYLE: Record<DiffLineKind, React.CSSProperties> = {
  meta: { color: "var(--text-muted)" },
  hunk: { color: "var(--accent)" },
  add: { background: "var(--code-add)", color: "var(--code-add-text)" },
  del: { background: "var(--code-del)", color: "var(--code-del-text)" },
  plain: {},
};

export function DiffView({ diff }: { diff: string }) {
  const lines = diff.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return (
    <div className="mono" style={s.diffBox}>
      {lines.map((line, i) => (
        <div key={i} style={{ ...s.diffLine, ...LINE_STYLE[diffLineKind(line)] }}>
          {line}
        </div>
      ))}
    </div>
  );
}
