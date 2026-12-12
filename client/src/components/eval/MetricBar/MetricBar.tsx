/* MetricBar — a thin coloured bar with its percentage; "—" with an empty track when unknown. */
"use client";

import React from "react";
import { ProgressBar } from "@devdigest/ui";
import { formatPct } from "@/lib/eval";

export function MetricBar({ value, color }: { value: number | null; color: string }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 40px", alignItems: "center", gap: 8, minWidth: 110 }}>
      <ProgressBar value={value == null ? 0 : value * 100} color={color} height={6} />
      <span className="tnum" style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "right" }}>
        {formatPct(value)}
      </span>
    </div>
  );
}
