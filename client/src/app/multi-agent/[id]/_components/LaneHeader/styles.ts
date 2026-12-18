import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  iconBox: (color: string): CSSProperties => ({
    width: 30,
    height: 30,
    flexShrink: 0,
    display: "grid",
    placeItems: "center",
    borderRadius: 7,
    color,
    background: `color-mix(in srgb, ${color} 14%, transparent)`,
  }),
  text: { display: "grid", gap: 2, minWidth: 0, flex: 1 } satisfies CSSProperties,
  name: { fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  status: { fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  meta: { fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)", wordBreak: "break-word" } satisfies CSSProperties,
  dash: { color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
