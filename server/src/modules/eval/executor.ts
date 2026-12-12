import { reviewPullRequest, renderSkillBlock, type ReviewStrategy } from '@devdigest/reviewer-core';
import type { EvalRunResult, LLMProvider } from '@devdigest/shared';
import { aggregateRun, runStatus, scoreCase, type RunCaseOutcome } from './scoring.js';
import { evalTaskLine } from './helpers.js';
import type { CaseSnapshot, EvalDeps, StoredConfigSnapshot } from './types.js';

const STRATEGIES: readonly string[] = ['single-pass', 'map-reduce', 'auto'];

/**
 * Background eval run. Reads only the snapshot taken at start (cases +
 * configuration), calls the review engine once per case, sequentially, with no
 * repo-intel context, and scores the grounded findings in code (no LLM).
 * Writes only `eval_runs` / `eval_run_results`, never `agent_runs`/`reviews`.
 */
export class EvalRunExecutor {
  constructor(private deps: Pick<EvalDeps, 'store' | 'parseDiff' | 'now'>) {}

  /** Never rejects: every failure ends in a recorded run status. */
  async execute(
    runId: string,
    snapshot: CaseSnapshot[],
    config: StoredConfigSnapshot,
    llm: LLMProvider,
  ): Promise<void> {
    const { store, now } = this.deps;
    const outcomes: RunCaseOutcome[] = [];
    try {
      for (const [position, c] of snapshot.entries()) {
        const { result, outcome } = await this.runCase(runId, position, c, config, llm);
        try {
          await store.recordResult(runId, position, result);
          outcomes.push(outcome);
        } catch (err) {
          // AC-40: a result that cannot be stored counts as an errored case; the loop goes on.
          outcomes.push({ status: 'error', costUsd: null });
          console.error(`eval run ${runId}: could not record case ${c.name}: ${(err as Error).message}`);
        }
      }
      const { metrics, cost_usd } = aggregateRun(outcomes);
      await store.finishRun(
        runId,
        { status: runStatus(outcomes.map((o) => o.status)), metrics, costUsd: cost_usd, error: null },
        now(),
      );
    } catch (err) {
      await store
        .finishRun(
          runId,
          { status: 'failed', metrics: null, costUsd: null, error: (err as Error).message },
          now(),
        )
        .catch(() => undefined);
    }
  }

  private async runCase(
    runId: string,
    position: number,
    c: CaseSnapshot,
    config: StoredConfigSnapshot,
    llm: LLMProvider,
  ): Promise<{ result: EvalRunResult; outcome: RunCaseOutcome }> {
    const base = { case_id: c.case_id, case_name: c.name };
    try {
      const review = await reviewPullRequest({
        systemPrompt: config.system_prompt,
        model: config.model,
        diff: this.deps.parseDiff(c.input_diff),
        llm,
        strategy: (STRATEGIES.includes(config.strategy) ? config.strategy : 'single-pass') as ReviewStrategy,
        ...(config.skills.length > 0 ? { skills: config.skills.map(renderSkillBlock) } : {}),
        ...(c.pr_body ? { prDescription: c.pr_body } : {}),
        task: evalTaskLine(c.pr_title),
        sessionId: `eval:${runId}:${position}`,
      });
      const grounded = review.review.findings;
      const score = scoreCase(c.expectations, grounded, review.dropped.length);
      const status = score.passed ? 'passed' : 'failed';
      return {
        result: {
          ...base,
          status,
          expectations: score.outcomes,
          findings: grounded,
          invalid_citations: review.dropped,
          unlabeled_findings: score.unlabeled,
          returned_findings: score.returned,
          cost_usd: review.costUsd,
          error: null,
        },
        outcome: { status, score, costUsd: review.costUsd },
      };
    } catch (err) {
      // AC-40: one failing case never stops the run.
      return {
        result: {
          ...base,
          status: 'error',
          expectations: [],
          findings: [],
          invalid_citations: [],
          unlabeled_findings: 0,
          returned_findings: 0,
          cost_usd: null,
          error: (err as Error).message,
        },
        outcome: { status: 'error', costUsd: null },
      };
    }
  }
}
