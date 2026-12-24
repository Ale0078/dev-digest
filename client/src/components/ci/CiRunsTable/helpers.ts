import type { CiRunListItem } from "@devdigest/shared";

export type StatusKey = "succeeded" | "noFindings" | "failed" | "running";

/** i18n key (under `runs.status`) of a run's status text; shown next to every colour cue (NFR-7). */
export function statusKey(run: Pick<CiRunListItem, "status" | "findings_count">): StatusKey {
  if (run.status === "running") return "running";
  if (run.status === "failed") return "failed";
  return run.findings_count === 0 ? "noFindings" : "succeeded";
}

export const STATUS_COLORS: Record<StatusKey, { color: string; bg: string }> = {
  succeeded: { color: "var(--ok)", bg: "var(--ok-bg)" },
  noFindings: { color: "var(--ok)", bg: "var(--ok-bg)" },
  failed: { color: "var(--crit)", bg: "var(--crit-bg)" },
  running: { color: "var(--accent)", bg: "var(--accent-bg)" },
};

export const VERDICT_COLORS: Record<NonNullable<CiRunListItem["verdict"]>, { color: string; bg: string }> = {
  request_changes: { color: "var(--crit)", bg: "var(--crit-bg)" },
  comment: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
};

/** Only http(s) URLs become links; anything else renders as plain text. */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
