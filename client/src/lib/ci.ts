/* ci.ts — pure rules of the Export-to-CI wizard and the CI views. No React, no I/O. */
import { parseDocument } from "yaml";
import type { CiErrorCode, CiFailOn, CiPostAs, CiTrigger } from "@devdigest/shared";

/** Triggers preselected on first open of Configure (AC-8). */
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];

/** All selectable triggers, in display order. */
export const ALL_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];

/** "Fail CI on" gate values (labels are i18n'd in the CI tab). */
export const CI_FAIL_ON_VALUES: readonly CiFailOn[] = ["never", "critical", "warning", "any"];

export const DEFAULT_POST_AS: CiPostAs = "github_review";
export const POST_AS_VALUES: readonly CiPostAs[] = ["github_review", "pr_comment", "none"];

/** Runs per page: CI Runs page (AC-76) and the agent's CI tab (AC-80). */
export const CI_RUNS_PAGE_SIZE = 50;
export const CI_TAB_PAGE_SIZE = 20;

export const OPENROUTER = "openrouter";

export type YamlCheck = { ok: true } | { ok: false; line: number; message: string };

/** Parse the workflow text; the first error carries its 1-based line (AC-18). */
export function validateWorkflowYaml(text: string): YamlCheck {
  const err = parseDocument(text).errors[0];
  if (!err) return { ok: true };
  const line = err.linePos?.[0]?.line ?? 1;
  // yaml appends " at line N, column M:" plus a code frame; keep the first sentence only.
  const message = (err.message.split("\n")[0] ?? "").replace(/ at line \d+, column \d+:?$/, "");
  return { ok: false, line, message };
}

/** Key of the Configure settings the generated workflow depends on (AC-19). */
export function configKey(triggers: readonly CiTrigger[], postAs: CiPostAs, repo: string): string {
  const sorted = [...triggers].sort();
  return `${sorted.join(",")}|${postAs}|${repo}`;
}

/** Triggers in canonical order, so a toggle never reorders the request body. */
export function toggleTrigger(current: readonly CiTrigger[], t: CiTrigger): CiTrigger[] {
  const next = current.includes(t) ? current.filter((x) => x !== t) : [...current, t];
  return ALL_TRIGGERS.filter((x) => next.includes(x));
}

/** The wizard's own error kinds, derived from the API error code / status. */
export type WizardErrorKind =
  | "runner_unavailable"
  | "token_missing"
  | "workflow_scope"
  | "github"
  | "other";

const KNOWN: ReadonlySet<CiErrorCode> = new Set<CiErrorCode>([
  "ci_runner_unavailable",
  "github_token_missing",
  "github_workflow_scope",
  "github_error",
]);

export function wizardErrorKind(code: string | undefined): WizardErrorKind {
  if (!code || !KNOWN.has(code as CiErrorCode)) return "other";
  switch (code as CiErrorCode) {
    case "ci_runner_unavailable":
      return "runner_unavailable";
    case "github_token_missing":
      return "token_missing";
    case "github_workflow_scope":
      return "workflow_scope";
    default:
      return "github";
  }
}

/** `{status, message}` of a `github_error` envelope's details, when present. */
export function githubErrorDetails(details: unknown): { status: number | null; message: string } | null {
  if (!details || typeof details !== "object") return null;
  const d = details as { status?: unknown; message?: unknown };
  return {
    status: typeof d.status === "number" ? d.status : null,
    message: typeof d.message === "string" ? d.message : "",
  };
}

const REVOKE_DELAY_MS = 1000;

/** Download an in-memory blob under a file name (browser only). */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/** Duration in the browser locale ("1m 05s" / "42s"); null → "—" (AC-77). */
export function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const total = Math.round(ms / 1000);
  const unit = (value: number, u: "minute" | "second") =>
    new Intl.NumberFormat(undefined, { style: "unit", unit: u, unitDisplay: "narrow" }).format(value);
  const m = Math.floor(total / 60);
  return m > 0 ? `${unit(m, "minute")} ${unit(total % 60, "second")}` : unit(total, "second");
}

/** "4 minutes ago" in the browser locale; the raw string when it does not parse. */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const sec = Math.round((t - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(sec, "second");
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86400), "day");
}

/** Local date of an ISO timestamp; the raw string when it does not parse. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
}
