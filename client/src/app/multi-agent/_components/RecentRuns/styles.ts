import type { CSSProperties } from "react";

export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 960, margin: "0 auto", display: "grid", gap: 22 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  subtitle: { margin: "4px 0 0", fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  list: { display: "grid", gap: 10, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    padding: "12px 16px",
    border: "1px solid var(--border)",
    borderRadius: 9,
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    textDecoration: "none",
  } satisfies CSSProperties,
  title: { fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  meta: { display: "flex", alignItems: "center", gap: 14, fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  status: (kind: "running" | "failed" | "done"): CSSProperties => ({
    fontWeight: 600,
    color:
      kind === "failed" ? "var(--danger, #e5484d)" : kind === "running" ? "var(--accent)" : "var(--text-secondary)",
  }),
  error: { fontSize: 13, color: "var(--danger, #e5484d)" } satisfies CSSProperties,
} as const;
