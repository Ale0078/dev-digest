/* Test fixtures for the results components. */
import type { FindingRecord, ReviewRecord, RunSummary } from "@devdigest/shared";
import type { Lane } from "../helpers";

export const finding = (id: string, over: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: "Finding " + id,
  file: "src/a.ts",
  start_line: 10,
  end_line: 12,
  rationale: "why",
  suggestion: null,
  confidence: 0.98,
  review_id: "v" + id,
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

export const lane = (
  runId: string,
  name: string | null,
  status: string,
  findings: FindingRecord[] = [],
  over: Partial<RunSummary> = {},
  summary: string | null = null,
): Lane => {
  const run = {
    run_id: runId,
    agent_id: "ag-" + runId,
    agent_name: name,
    status,
    error: null,
    duration_ms: 8200,
    cost_usd: 0.06,
    score: 82,
    findings_count: findings.length,
    ...over,
  } as RunSummary;
  const review = status === "done"
    ? ({ id: "v-" + runId, run_id: runId, agent_id: run.agent_id, agent_name: name, kind: "review", score: run.score, summary, findings } as unknown as ReviewRecord)
    : null;
  return { run, review, findings };
};
