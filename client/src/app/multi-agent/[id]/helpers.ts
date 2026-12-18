/* helpers.ts — pure view-model for the multi-agent results page (SPEC-04). */
import type { FindingRecord, ReviewRecord, RunSummary } from "@devdigest/shared";

/** One lane = one agent's run, with its stored review (null until the run is done). */
export interface Lane {
  run: RunSummary;
  review: ReviewRecord | null;
  findings: FindingRecord[];
}

export type LaneStatus = "running" | "done" | "failed" | "cancelled" | "other";

export function laneStatus(run: Pick<RunSummary, "status">): LaneStatus {
  const s = run.status;
  return s === "running" || s === "done" || s === "failed" || s === "cancelled" ? s : "other";
}

/** Pair each lane run with its review (same `run_id`); keeps the order of `lanes`. */
export function toLanes(lanes: RunSummary[], reviews: ReviewRecord[]): Lane[] {
  return lanes.map((run) => {
    const review = reviews.find((r) => r.run_id === run.run_id && r.kind === "review") ?? reviews.find((r) => r.run_id === run.run_id) ?? null;
    return { run, review, findings: review?.findings ?? [] };
  });
}

/** Visual identity of a lane (design: coloured top edge + tinted icon). Purely cosmetic. */
export interface LaneTone {
  color: string;
  icon: "Shield" | "Zap" | "FlaskConical" | "Lightbulb" | "Users" | "Code" | "Bug" | "Cpu";
}

const TONE_BY_KEYWORD: [RegExp, LaneTone][] = [
  [/secur/i, { color: "var(--crit)", icon: "Shield" }],
  [/perf/i, { color: "var(--warn)", icon: "Zap" }],
  [/test/i, { color: "var(--ok)", icon: "FlaskConical" }],
  [/mentor|junior|learn/i, { color: "var(--sugg)", icon: "Lightbulb" }],
  [/customer|user|ux/i, { color: "#a78bfa", icon: "Users" }],
  [/style|convention|arch/i, { color: "#22d3ee", icon: "Code" }],
  [/bug|correct/i, { color: "var(--crit)", icon: "Bug" }],
];
const FALLBACK_COLORS = ["var(--accent)", "#a78bfa", "var(--ok)", "var(--warn)", "#22d3ee", "#f472b6"];

/** Tone from the agent name's keywords, else a palette colour by lane position. */
export function laneTone(name: string | null, index: number): LaneTone {
  const hit = name ? TONE_BY_KEYWORD.find(([re]) => re.test(name)) : undefined;
  return hit ? hit[1] : { color: FALLBACK_COLORS[index % FALLBACK_COLORS.length]!, icon: "Cpu" };
}
