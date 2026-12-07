import type { FindingRecord } from "@devdigest/shared";

/** Blockers of a review: CRITICAL findings the user has not dismissed. Shared by the run accordion and the PR Brief banner. */
export function countBlockers(findings: Pick<FindingRecord, "severity" | "dismissed_at">[]): number {
  return findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
}
