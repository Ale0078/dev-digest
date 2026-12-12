import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 20, maxWidth: 1040 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  link: { fontSize: 12.5, color: "var(--text-muted)", textDecoration: "none" } satisfies CSSProperties,
  metrics: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 16px",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    flexWrap: "wrap",
  } satisfies CSSProperties,
  rowMain: { display: "grid", gap: 2, minWidth: 0, flex: 1 } satisfies CSSProperties,
  rowName: { fontWeight: 600, fontSize: 14, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  result: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  rowRight: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  modalBody: { padding: "18px 24px", fontSize: 13.5 } satisfies CSSProperties,
  modalActions: { display: "flex", gap: 8, justifyContent: "flex-end" } satisfies CSSProperties,
} as const;
