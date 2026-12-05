import type { CSSProperties } from "react";

/** Co-located styles for the skill ContextTab. */
export const s = {
  wrap: { maxWidth: 760 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  counter: { marginLeft: "auto", fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  estimate: { fontSize: 13, color: "var(--text-secondary)", margin: "6px 0 0" } satisfies CSSProperties,
  hint: { fontSize: 13, color: "var(--text-muted)", margin: "6px 0 12px" } satisfies CSSProperties,
  notice: {
    fontSize: 13,
    padding: "8px 12px",
    margin: "10px 0",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  sub: { fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-muted)", margin: "18px 0 6px" } satisfies CSSProperties,
  pre: {
    margin: 0,
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    fontSize: 12.5,
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
  } satisfies CSSProperties,
  error: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 13,
    padding: "8px 12px",
    margin: "12px 0 0",
    borderRadius: 8,
    border: "1px solid var(--crit)",
    background: "var(--crit-bg)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  actions: { display: "flex", gap: 10, marginTop: 16 } satisfies CSSProperties,
} as const;
