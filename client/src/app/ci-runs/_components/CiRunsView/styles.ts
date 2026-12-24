import type { CSSProperties } from "react";

export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 1280, margin: "0 auto", display: "grid", gap: 18 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  titleBox: { flex: 1, minWidth: 240 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  subtitle: { margin: "4px 0 0", fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  link: { color: "var(--accent)", textDecoration: "none", fontSize: 14, textAlign: "center" } satisfies CSSProperties,
  empty: { display: "grid", justifyItems: "center", gap: 4 } satisfies CSSProperties,
} as const;
