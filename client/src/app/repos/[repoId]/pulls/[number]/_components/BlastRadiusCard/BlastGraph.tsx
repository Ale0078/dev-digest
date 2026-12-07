/* BlastGraph — plain SVG, 3 columns (symbols -> callers -> endpoints/crons), curved edges. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import { GRAPH_GEOMETRY } from "./constants";
import { layoutBlastGraph, type GraphNodeKind } from "./helpers";
import { s } from "./styles";

const COLORS: Record<GraphNodeKind, { fill: string; stroke: string }> = {
  symbol: { fill: "var(--bg-primary)", stroke: "var(--accent)" },
  caller: { fill: "var(--bg-primary)", stroke: "var(--border-strong)" },
  endpoint: { fill: "var(--bg-primary)", stroke: "var(--accent-text)" },
  cron: { fill: "var(--warn-bg)", stroke: "var(--warn)" },
};
const LEGEND: { kind: GraphNodeKind; key: "changed" | "callers" | "endpoints" | "crons" }[] = [
  { kind: "symbol", key: "changed" },
  { kind: "caller", key: "callers" },
  { kind: "endpoint", key: "endpoints" },
  { kind: "cron", key: "crons" },
];

export function BlastGraph({ blast }: { blast: BlastRadius }) {
  const t = useTranslations("blast");
  const layout = React.useMemo(() => layoutBlastGraph(blast, GRAPH_GEOMETRY), [blast]);
  if (layout.nodes.length === 0) return <p style={s.muted}>{t("graph.empty")}</p>;
  const { nodeW, nodeH } = GRAPH_GEOMETRY;
  return (
    <div>
      <div style={s.graphWrap}>
        <svg
          role="img"
          aria-label={t("graph.ariaLabel")}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
        >
          {layout.edges.map((e) => (
            <path key={`${e.from}>${e.to}`} d={e.d} fill="none" stroke="var(--border-strong)" strokeWidth={1} opacity={0.7} />
          ))}
          {layout.nodes.map((n) => (
            <g key={n.id}>
              <rect x={n.x} y={n.y} width={nodeW} height={nodeH} rx={8} fill={COLORS[n.kind].fill} stroke={COLORS[n.kind].stroke} strokeWidth={n.kind === "symbol" || n.kind === "endpoint" ? 1.5 : 1} />
              <text x={n.x + 10} y={n.y + nodeH / 2 + 4} fontSize={12} fontFamily="var(--font-mono, monospace)" fill="var(--text-primary)">
                {n.label.length > 30 ? `${n.label.slice(0, 29)}…` : n.label}
                <title>{n.label}</title>
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div style={s.legend}>
        {LEGEND.map(({ kind, key }) => (
          <span key={kind} style={s.legendItem}>
            <span style={s.swatch(COLORS[kind].stroke)} />
            {t(`graph.legend.${key}`)}
          </span>
        ))}
      </div>
    </div>
  );
}
