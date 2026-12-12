/* MetricTile — one eval metric card: uppercase label, optional sparkline, coloured value and a
   signed text delta ("▲ +4pt"); the glyph is decoration, the signed text is the label (NFR-6). */
"use client";

import React from "react";
import { Sparkline } from "@devdigest/ui";

export type MetricDelta = { text: string; dir: "up" | "down" | "flat" | null };

const GLYPH = { up: "▲", down: "▼", flat: "–" } as const;
const DELTA_COLOR = { up: "var(--ok)", down: "var(--crit)", flat: "var(--text-muted)" } as const;

export function MetricTile({
  label,
  value,
  color,
  delta,
  deltaTitle,
  trend,
  from,
}: {
  label: string;
  value: string;
  /** Colour of the value; the primary text colour when omitted. */
  color?: string;
  /** Signed text such as "+4pt" with its direction; omitted when unknown. */
  delta?: MetricDelta | null;
  deltaTitle?: string;
  /** Metric over time, oldest to newest; the sparkline needs at least two points. */
  trend?: number[];
  /** Previous value shown muted before an arrow ("78% → 82%"). */
  from?: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        minWidth: 160,
        padding: 18,
        borderRadius: 9,
        border: "1px solid var(--border)",
        background: "var(--bg-elevated)",
        display: "grid",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            color: "var(--text-muted)",
          }}
        >
          {label}
        </span>
        {trend && trend.length >= 2 && <Sparkline data={trend} color={color} w={90} h={28} />}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        {from != null && (
          <>
            <span className="tnum" style={{ fontSize: 20, color: "var(--text-muted)" }}>
              {from}
            </span>
            <span aria-hidden style={{ color: "var(--text-muted)" }}>
              →
            </span>
          </>
        )}
        <span className="tnum" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1, color: color ?? "var(--text-primary)" }}>
          {value}
        </span>
        {delta && (
          <span
            className="tnum"
            title={deltaTitle}
            style={{ fontSize: 13, fontWeight: 600, color: DELTA_COLOR[delta.dir ?? "flat"] }}
          >
            {delta.dir && (
              <span aria-hidden style={{ marginRight: 4 }}>
                {GLYPH[delta.dir]}
              </span>
            )}
            {delta.text}
          </span>
        )}
      </div>
    </div>
  );
}
