import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 20, maxWidth: 980 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)" } satisfies CSSProperties,
  metrics: { display: "flex", gap: 14, flexWrap: "wrap" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 14px",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    flexWrap: "wrap",
  } satisfies CSSProperties,
  rowName: { fontWeight: 600, fontSize: 13.5, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  result: { fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  modalBody: { padding: "18px 24px", fontSize: 13.5 } satisfies CSSProperties,
  modalActions: { display: "flex", gap: 8, justifyContent: "flex-end" } satisfies CSSProperties,
} as const;
