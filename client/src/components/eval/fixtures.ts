/* Test fixtures for eval screens: plain objects typed with the shared contracts. */
import type { EvalCase, EvalRun, EvalRunRecord, EvalRunResult } from "@devdigest/shared";

export function makeRun(over: Omit<Partial<EvalRun>, "metrics"> & { metrics?: Partial<EvalRun["metrics"]> } = {}): EvalRun {
  const { metrics, ...rest } = over;
  return {
    id: "run-1",
    agent_id: "agent-1",
    agent_name: "Security reviewer",
    status: "done",
    started_at: "2026-12-01T10:00:00.000Z",
    finished_at: "2026-12-01T10:05:00.000Z",
    dataset_version: 3,
    prompt_version: 2,
    provider: "openai",
    model: "gpt-4.1",
    config: {
      provider: "openai",
      model: "gpt-4.1",
      system_prompt: "You review code.",
      prompt_version: 2,
      strategy: "single-pass",
      skills: [],
    },
    cost_usd: 0.1234,
    progress: { done: 4, total: 4 },
    metrics: {
      recall: 0.8,
      precision: 0.9,
      grounding_pass_rate: 1,
      invalid_citations: 0,
      unlabeled_findings: 1,
      cases_passed: 3,
      cases_scored: 4,
      cases_total: 4,
      ...metrics,
    },
    error: null,
    ...rest,
  };
}

export function makeCase(over: Partial<EvalCase> = {}): EvalCase {
  return {
    id: "case-1",
    agent_id: "agent-1",
    owner_kind: "agent",
    owner_id: "agent-1",
    name: "stripe-key-leak",
    input_diff: "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b\n",
    pr_title: "Add Stripe",
    pr_body: "Wire up payments.",
    expectations: [{ kind: "must_find", file: "src/a.ts", start_line: 1, end_line: 2 }],
    notes: null,
    status: "confirmed",
    source_finding_id: null,
    created_at: "2026-12-01T09:00:00.000Z",
    updated_at: "2026-12-01T09:00:00.000Z",
    ...over,
  };
}

export function makeResult(over: Partial<EvalRunResult> = {}): EvalRunResult {
  return {
    case_id: "case-1",
    case_name: "stripe-key-leak",
    status: "passed",
    expectations: [{ kind: "must_find", file: "src/a.ts", start_line: 1, end_line: 2, outcome: "found" }],
    findings: [],
    invalid_citations: [],
    unlabeled_findings: 0,
    returned_findings: 0,
    cost_usd: 0.01,
    error: null,
    ...over,
  };
}

export function makeRunRecord(over: Partial<EvalRunRecord> = {}): EvalRunRecord {
  return { ...makeRun(), results: [makeResult()], ...over } as EvalRunRecord;
}
