import type { BriefInput, ReviewRecord } from "@devdigest/shared";
import type { FeatureModelDef } from "@/lib/types";
import { BRIEF_FEATURE_ID, KINDS_WITH_REF } from "./constants";

/**
 * `path`, `path:line` or `path:start-end` → the path and the start line (null when none).
 * Mirror of `parseRiskRef` in `reviewer-core/src/brief.ts` (the client has no reviewer-core alias):
 * keep the two in step; both tests pin `path:start-end` → start line.
 */
export function parseRiskRef(ref: string): { path: string; line: number | null } {
  const m = /^(.+?):(\d+)(?:-(\d+))?$/.exec(ref.trim());
  if (!m) return { path: ref.trim(), line: null };
  const line = Number(m[2]);
  return { path: m[1]!, line: line >= 1 ? line : null };
}

/** The model configured for Risk Brief in Settings, else the registry default (null when unknown). */
export function briefModelName(
  settings: { feature_models?: Record<string, { model: string } | undefined> } | undefined,
  registry: FeatureModelDef[],
): string | null {
  return (
    settings?.feature_models?.[BRIEF_FEATURE_ID]?.model ??
    registry.find((f) => f.id === BRIEF_FEATURE_ID)?.defaultModel ??
    null
  );
}

const k = (n: number) => `${(n / 1000).toFixed(1)}K`;

/** Token in→out summary as the brief footer prints it, e.g. "8.2K→1.3K". (The shared `formatTokens` prints "8k→1.3k".) */
export function formatBriefTokens(tokensIn: number, tokensOut: number): string {
  return `${k(tokensIn)}→${k(tokensOut)}`;
}

/** USD cost as the brief footer prints it, e.g. "$0.014"; unknown (null) is "—", never "$0". */
export function formatBriefCost(usd: number | null | undefined): string {
  if (usd == null) return "—";
  if (usd > 0 && usd < 0.001) return "<$0.001";
  return `$${usd.toFixed(usd < 1 ? 3 : 2)}`;
}

/** Generation time, e.g. "850ms" or "3.2s". */
export function formatBriefDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** Inventory entries recorded as missing (named in the notice above the summary). */
export function missingInputs(inputs: BriefInput[]): BriefInput[] {
  return inputs.filter((i) => i.status === "missing");
}

/** The newest review of kind `review` that has a verdict, or null when the PR has none yet. */
export function newestCompletedReview(reviews: ReviewRecord[] | undefined): ReviewRecord | null {
  let best: ReviewRecord | null = null;
  for (const r of reviews ?? []) {
    if (r.kind !== "review" || r.verdict == null) continue;
    if (!best || r.created_at > best.created_at) best = r;
  }
  return best;
}

/** Display name of an inventory entry: the kind label, plus the reference for kinds that can occur many times. */
export function inputLabel(input: BriefInput, kindLabel: string): string {
  return KINDS_WITH_REF.has(input.kind) && input.ref ? `${kindLabel} ${input.ref}` : kindLabel;
}
