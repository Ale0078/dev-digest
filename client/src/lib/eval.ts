/* lib/eval.ts — pure helpers for the eval pipeline screens (no I/O, no React).
   Two consumers: the agent editor Evals tab and the /eval pages. */
import { z } from "zod";
import type {
  EvalCase,
  EvalExpectation,
  EvalRun,
  EvalRunRecord,
  EvalTrendPoint,
} from "@devdigest/shared";

/* Client-local copy of the `EvalExpectations` contract. `next build` cannot resolve the
   `.js` import specifiers inside `vendor/shared` for a runtime import (plan risk R2), so
   the client imports only types from it. `eval.test.ts` checks this schema against the
   contract, so a contract change that is not copied here fails the test. */
export const ExpectationsSchema = z
  .array(
    z
      .object({
        kind: z.enum(["must_find", "must_not_flag"]),
        file: z.string().min(1),
        start_line: z.number().int().min(1),
        end_line: z.number().int().min(1),
        severity: z.enum(["CRITICAL", "WARNING", "SUGGESTION"]).optional(),
        category: z.enum(["bug", "security", "perf", "style", "test"]).optional(),
        title: z.string().optional(),
      })
      .superRefine((v, ctx) => {
        if (v.start_line > v.end_line) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "start_line must be less than or equal to end_line",
            path: ["end_line"],
          });
        }
      }),
  )
  .min(1);

/** Percentage of a 0..1 ratio, or "—" when the ratio is undefined (zero denominator). */
export function formatPct(v: number | null | undefined): string {
  if (v == null) return "—";
  return `${Math.round(v * 100)}%`;
}

/** Newer-minus-older difference in percentage points: "+4pt" / "−2pt" / "0pt". */
export function deltaPt(newer: number | null | undefined, older: number | null | undefined): string | null {
  if (newer == null || older == null) return null;
  const pts = Math.round((newer - older) * 100);
  if (pts > 0) return `+${pts}pt`;
  if (pts < 0) return `−${Math.abs(pts)}pt`;
  return "0pt";
}

export function isRunning(run: Pick<EvalRun, "status"> | null | undefined): boolean {
  return run?.status === "running";
}

export function anyRunning(runs: ReadonlyArray<Pick<EvalRun, "status">> | null | undefined): boolean {
  return !!runs?.some(isRunning);
}

/** Latest finished run (status `done`) of a newest-first list. */
export function latestDone<T extends Pick<EvalRun, "status">>(runs: readonly T[] | null | undefined): T | null {
  return runs?.find((r) => r.status === "done") ?? null;
}

/** The done run right before `run` in a newest-first list. */
export function previousDone<T extends Pick<EvalRun, "id" | "status">>(
  runs: readonly T[] | null | undefined,
  run: Pick<EvalRun, "id">,
): T | null {
  if (!runs) return null;
  const at = runs.findIndex((r) => r.id === run.id);
  if (at < 0) return null;
  return runs.slice(at + 1).find((r) => r.status === "done") ?? null;
}

export type DroppedMetric = "recall" | "precision" | "grounding_pass_rate";
const WATCHED: DroppedMetric[] = ["recall", "precision", "grounding_pass_rate"];

/** Metrics that got lower from `prev` to `latest`, with the drop in whole percentage points (AC-69). */
export function metricDrops(
  latest: Pick<EvalRun, "metrics"> | null | undefined,
  prev: Pick<EvalRun, "metrics"> | null | undefined,
): Array<{ metric: DroppedMetric; pts: number }> {
  if (!latest || !prev) return [];
  const out: Array<{ metric: DroppedMetric; pts: number }> = [];
  for (const metric of WATCHED) {
    const a = latest.metrics[metric];
    const b = prev.metrics[metric];
    if (a == null || b == null) continue;
    const pts = Math.round((b - a) * 100);
    if (pts > 0) out.push({ metric, pts });
  }
  return out;
}

export function progressLabel(run: Pick<EvalRun, "progress">): { done: number; total: number } {
  return { done: run.progress.done, total: run.progress.total };
}

/** Distinct expectation kinds of a case, in first-seen order. */
export function expectationKinds(c: Pick<EvalCase, "expectations">): EvalExpectation["kind"][] {
  const seen: EvalExpectation["kind"][] = [];
  for (const e of c.expectations) if (!seen.includes(e.kind)) seen.push(e.kind);
  return seen;
}

export type ParsedExpectations =
  | { ok: true; value: EvalExpectation[] }
  | { ok: false; kind: "json" | "schema"; message: string; path: string };

/** Parse the expectations textarea: JSON syntax first, then the shared schema (AC-14). */
export function parseExpectationsText(text: string): ParsedExpectations {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, kind: "json", message: e instanceof Error ? e.message : "Invalid JSON", path: "" };
  }
  const res = ExpectationsSchema.safeParse(raw);
  if (res.success) return { ok: true, value: res.data };
  const issue = res.error.issues[0];
  return {
    ok: false,
    kind: "schema",
    message: issue?.message ?? "Invalid expectations",
    path: (issue?.path ?? []).join("."),
  };
}

/** Local date and time of a run; the raw string when it does not parse. */
export function formatRunTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

/** Most recent runs shown on the dashboard (AC-75). */
export const RECENT_RUNS_SHOWN = 20;

/** Runs newest first by `started_at` (a copy; the input is not changed). */
export function sortNewestFirst<T extends Pick<EvalRun, "started_at">>(runs: readonly T[] | null | undefined): T[] {
  return [...(runs ?? [])].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}

/** Direction of a metric change, with the same rounding as `deltaPt`; null when unknown. */
export function deltaDir(
  newer: number | null | undefined,
  older: number | null | undefined,
): "up" | "down" | "flat" | null {
  if (newer == null || older == null) return null;
  const pts = Math.round((newer - older) * 100);
  if (pts > 0) return "up";
  if (pts < 0) return "down";
  return "flat";
}

/** Recall of the finished runs of one agent, oldest to newest (dashboard sparkline). */
export function doneRecallSeries(runs: readonly EvalRun[] | null | undefined, agentId: string): number[] {
  const out: number[] = [];
  for (const r of sortNewestFirst((runs ?? []).filter((x) => x.agent_id === agentId && x.status === "done")).reverse()) {
    if (r.metrics.recall != null) out.push(r.metrics.recall);
  }
  return out;
}

export type CompleteTrendPoint = EvalTrendPoint & {
  recall: number;
  precision: number;
  grounding_pass_rate: number;
};

/** Trend points whose three metrics are all known (the chart draws null as 0). */
export function completeTrend(trend: readonly EvalTrendPoint[] | null | undefined): CompleteTrendPoint[] {
  return (trend ?? []).filter(
    (p): p is CompleteTrendPoint => p.recall != null && p.precision != null && p.grounding_pass_rate != null,
  );
}

/** Lower bound of the trend chart: a tenth below the lowest value, never under 0; 0.6 with no points. */
export function trendYMin(points: readonly CompleteTrendPoint[]): number {
  if (points.length === 0) return 0.6;
  const min = Math.min(...points.flatMap((p) => [p.recall, p.precision, p.grounding_pass_rate]));
  return Math.max(0, Math.floor((min - 0.05) * 10) / 10);
}

/** Cases whose last run passed. */
export function passingCount(cases: ReadonlyArray<{ last_result: string }>): number {
  return cases.filter((c) => c.last_result === "passed").length;
}

export interface CaseRunResult {
  status: "passed" | "failed" | "error";
  expected: number;
  got: number;
  cost_usd: number | null;
}

/** Outcome of one case in a run: expected = `must_find` count, got = findings returned. */
export function caseRunResult(run: EvalRunRecord | null | undefined, caseId: string): CaseRunResult | null {
  const r = run?.results.find((x) => x.case_id === caseId);
  if (!r) return null;
  return {
    status: r.status,
    expected: r.expectations.filter((e) => e.kind === "must_find").length,
    got: r.findings.length,
    cost_usd: r.cost_usd,
  };
}

/** Severity and category of the first `must_find` expectation that has a severity. */
export function headlineExpectation(
  c: Pick<EvalCase, "expectations">,
): { severity: NonNullable<EvalExpectation["severity"]>; category: EvalExpectation["category"] } | null {
  const e = c.expectations.find((x) => x.kind === "must_find" && x.severity);
  return e && e.severity ? { severity: e.severity, category: e.category } : null;
}
