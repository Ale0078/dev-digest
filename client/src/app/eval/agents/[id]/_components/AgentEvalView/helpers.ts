import { formatCost } from "@/lib/format";
import type { DiffKind, DiffLine } from "@/lib/line-diff";

/** Marker shown in front of a line of the system-prompt diff; text, not colour only (NFR-6). */
export const DIFF_MARK: Record<DiffKind, string> = { same: " ", add: "+", del: "−" };

/** i18n key (under `eval.compare`) of a diff line's kind, used as the marker's accessible label. */
export const DIFF_LABEL: Record<DiffKind, "unchanged" | "added" | "removed"> = {
  same: "unchanged",
  add: "added",
  del: "removed",
};

/** Two runs ordered older → newer by start time. */
export function orderRuns<T extends { started_at: string }>(a: T, b: T): [T, T] {
  return a.started_at <= b.started_at ? [a, b] : [b, a];
}

/** True when any line of the system-prompt diff was added or removed. */
export function promptChanged(diff: DiffLine[]): boolean {
  return diff.some((l) => l.kind !== "same");
}

/** Signed cost change newer-minus-older ("+$0.0500" / "−$0.0100"); null when a cost is unknown. */
export function costDelta(older: number | null | undefined, newer: number | null | undefined): string | null {
  if (older == null || newer == null) return null;
  return `${newer >= older ? "+" : "−"}${formatCost(Math.abs(newer - older))}`;
}
