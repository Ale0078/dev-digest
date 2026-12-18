import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "grid", gap: 12 } satisfies CSSProperties,
  card: {
    border: "1px solid var(--border)",
    borderRadius: 9,
    background: "var(--bg-elevated)",
    overflow: "auto",
  } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "10px 14px",
    color: "var(--text-muted)",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    borderBottom: "1px solid var(--border)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  td: { padding: "10px 14px", borderBottom: "1px solid var(--border)", verticalAlign: "middle" } satisfies CSSProperties,
  mono: { fontSize: 12.5 } satisfies CSSProperties,
  muted: { fontSize: 12, color: "var(--text-muted)", marginTop: 2 } satisfies CSSProperties,
  link: { color: "var(--accent)", textDecoration: "none" } satisfies CSSProperties,
  skeleton: { display: "grid", gap: 10, padding: 14 } satisfies CSSProperties,
  pager: { display: "flex", alignItems: "center", gap: 12, justifyContent: "flex-end" } satisfies CSSProperties,
  pageLabel: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
