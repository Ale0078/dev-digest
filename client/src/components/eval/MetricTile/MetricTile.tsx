/* MetricTile — a kit MetricCard with a text delta ("+4pt"), never colour alone (NFR-6). */
"use client";

import React from "react";
import { MetricCard } from "@devdigest/ui";

export function MetricTile({
  label,
  value,
  deltaText,
}: {
  label: string;
  value: string;
  /** Pre-formatted newer-minus-older text such as "+4pt"; omitted when unknown. */
  deltaText?: string | null;
}) {
  return (
    <div style={{ flex: 1, minWidth: 160 }}>
      <MetricCard label={label} value={value} />
      {deltaText && (
        <div className="tnum" style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 6 }}>
          {deltaText}
        </div>
      )}
    </div>
  );
}
