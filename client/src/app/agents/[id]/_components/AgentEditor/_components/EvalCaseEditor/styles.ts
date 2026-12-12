import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 860 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  field: { display: "grid", gap: 6 } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  pre: {
    margin: 0,
    padding: "10px 12px",
    border: "1px solid var(--border)",
    borderRadius: 7,
    background: "var(--bg-surface)",
    fontSize: 12.5,
    maxHeight: 280,
    overflow: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  ok: { fontSize: 12.5, color: "var(--ok)" } satisfies CSSProperties,
  bad: { fontSize: 12.5, color: "var(--crit)" } satisfies CSSProperties,
  footer: { display: "flex", gap: 10, alignItems: "center" } satisfies CSSProperties,
} as const;
