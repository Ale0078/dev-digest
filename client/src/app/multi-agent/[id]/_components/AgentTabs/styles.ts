import type { CSSProperties } from "react";

export const s = {
  body: { display: "grid", gap: 12, paddingTop: 14 } satisfies CSSProperties,
  summary: { display: "grid", gap: 8, padding: 14, border: "1px solid var(--border)", borderRadius: 9, background: "var(--bg-elevated)" } satisfies CSSProperties,
  summaryText: { fontSize: 13.5, color: "var(--text-primary)", margin: 0 } satisfies CSSProperties,
  summaryFoot: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
