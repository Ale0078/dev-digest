import type { CSSProperties } from "react";

export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 960, margin: "0 auto", display: "grid", gap: 22 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  intro: { margin: "4px 0 0", fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  step: { display: "grid", gap: 10 } satisfies CSSProperties,
  stepHead: { display: "flex", alignItems: "center", justifyContent: "space-between" } satisfies CSSProperties,
  stepLabel: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  list: { display: "grid", gap: 10 } satisfies CSSProperties,
  card: (checked: boolean): CSSProperties => ({
    padding: "12px 16px",
    border: `1px solid ${checked ? "var(--accent)" : "var(--border)"}`,
    borderRadius: 9,
    background: "var(--bg-elevated)",
  }),
  cardBody: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, width: "100%" } satisfies CSSProperties,
  cardText: { display: "grid", gap: 2 } satisfies CSSProperties,
  name: { fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  description: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  estimate: { fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" } satisfies CSSProperties,
  total: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--danger, #e5484d)" } satisfies CSSProperties,
} as const;
