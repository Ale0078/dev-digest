import type {
  EvalAgentRuns,
  EvalCase,
  EvalCaseFromFinding,
  EvalCaseInput,
  EvalCaseList,
  EvalCaseUpdate,
  EvalDashboard,
  EvalExpectation,
  EvalRunRecord,
  EvalRunStart,
} from '@devdigest/shared';
import { ConfigError, ConflictError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { prFilesToDiffText } from '../reviews/helpers.js';
import { MSG, RECENT_RUNS_LIMIT } from './constants.js';
import { EvalRunExecutor } from './executor.js';
import { checkDiffText, diffFiles, expectationFromFinding, kindForDecision } from './helpers.js';
import type { EvalAgent, EvalDeps, StoredConfigSnapshot } from './types.js';

/** Eval use cases: curated cases per agent, snapshot runs, history. */
export class EvalService {
  private executor: EvalRunExecutor;

  constructor(private deps: EvalDeps) {
    this.executor = new EvalRunExecutor(deps);
  }

  // ---- cases ---------------------------------------------------------------

  async list(workspaceId: string, agentId: string): Promise<EvalCaseList> {
    await this.agent(workspaceId, agentId);
    return this.deps.store.listCases(workspaceId, agentId);
  }

  async get(workspaceId: string, caseId: string): Promise<EvalCase> {
    const row = await this.deps.store.getCase(workspaceId, caseId);
    if (!row) throw new NotFoundError('Eval case not found');
    return row;
  }

  async createFromFinding(
    workspaceId: string,
    findingId: string,
    input: EvalCaseFromFinding,
  ): Promise<EvalCase> {
    const { store, agents, now } = this.deps;
    const src = await store.findingSource(workspaceId, findingId);
    if (!src) throw new NotFoundError('Finding not found');
    if (!src.agentId) throw new ValidationError(MSG.findingWithoutAgent);
    // Q4: the review names an agent that has been deleted since.
    if (!(await agents.getById(workspaceId, src.agentId))) throw new ValidationError(MSG.agentGone);

    const kind = kindForDecision(src.finding.acceptedAt, src.finding.dismissedAt);
    if (!kind) throw new ValidationError(MSG.findingUndecided);

    const existing = await store.caseIdForFinding(workspaceId, findingId);
    if (existing) throw new ConflictError(MSG.caseExists, { existing_case_id: existing });

    const withPatch = src.files.filter((f) => f.patch);
    if (!withPatch.some((f) => f.path === src.finding.file)) {
      throw new ValidationError(MSG.fileNotInStoredDiff, { field: 'file' });
    }
    return store.insertCase(
      workspaceId,
      {
        agentId: src.agentId,
        name: input.name,
        inputDiff: prFilesToDiffText(withPatch),
        prTitle: src.pull.title,
        prBody: src.pull.body ?? '',
        expectations: [expectationFromFinding(src.finding, kind)],
        notes: null,
        // AC-4 / AC-5: accepted -> confirmed, dismissed -> draft
        status: kind === 'must_find' ? 'confirmed' : 'draft',
        sourceFindingId: findingId,
      },
      now(),
    );
  }

  async createManual(workspaceId: string, agentId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.agent(workspaceId, agentId);
    const parsed = this.parseCaseDiff(input.input_diff);
    this.checkExpectationFiles(input.expectations, parsed);
    return this.deps.store.insertCase(
      workspaceId,
      {
        agentId,
        name: input.name,
        inputDiff: input.input_diff,
        prTitle: input.pr_title,
        prBody: input.pr_body,
        expectations: input.expectations,
        notes: input.notes ?? null,
        status: 'confirmed',
        sourceFindingId: null,
      },
      this.deps.now(),
    );
  }

  async update(workspaceId: string, caseId: string, input: EvalCaseUpdate): Promise<EvalCase> {
    const current = await this.get(workspaceId, caseId);
    this.checkExpectationFiles(input.expectations, diffFiles(this.deps.parseDiff(current.input_diff)));
    const row = await this.deps.store.updateCase(
      workspaceId,
      caseId,
      { name: input.name, expectations: input.expectations, notes: input.notes ?? null },
      this.deps.now(),
    );
    if (!row) throw new NotFoundError('Eval case not found');
    return row;
  }

  async confirm(workspaceId: string, caseId: string): Promise<EvalCase> {
    const row = await this.deps.store.confirmCase(workspaceId, caseId, this.deps.now());
    if (!row) throw new NotFoundError('Eval case not found');
    return row;
  }

  async delete(workspaceId: string, caseId: string): Promise<{ ok: true }> {
    if (!(await this.deps.store.deleteCase(workspaceId, caseId))) {
      throw new NotFoundError('Eval case not found');
    }
    return { ok: true };
  }

  // ---- runs ----------------------------------------------------------------

  async startRun(workspaceId: string, agentId: string): Promise<EvalRunStart> {
    const { store, agents, llm, now } = this.deps;
    const agent = await this.agent(workspaceId, agentId);
    if ((await store.countConfirmed(workspaceId, agentId)) === 0) {
      throw new ValidationError(MSG.noConfirmedCases);
    }
    if (await store.hasRunning(workspaceId, agentId)) throw new ConflictError(MSG.runInProgress);

    // AC-42: a missing key is a 4xx naming Settings, not the 500 ConfigError (env-var name).
    let provider;
    try {
      provider = await llm(agent.provider);
    } catch (err) {
      if (!(err instanceof ConfigError)) throw err;
      throw new ValidationError(MSG.noApiKey(agent.provider));
    }

    const skills = await agents.effectiveSkills(agent.id);
    const config: StoredConfigSnapshot = {
      provider: agent.provider,
      model: agent.model,
      system_prompt: agent.systemPrompt,
      prompt_version: agent.version,
      strategy: agent.strategy,
      skills: skills.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
        description: s.description,
        body: s.body,
      })),
    };
    const { runId, snapshot } = await store.createRun(workspaceId, agentId, config, now());
    // Fire and forget: the client polls GET /eval-runs/:id for progress.
    void this.executor.execute(runId, snapshot, config, provider);
    return { run_id: runId, status: 'running' };
  }

  async listRuns(workspaceId: string, agentId: string): Promise<EvalAgentRuns> {
    await this.agent(workspaceId, agentId);
    const runs = await this.deps.store.listRuns(workspaceId, agentId);
    const trend = runs
      .filter((r) => r.status === 'done')
      .reverse() // newest first -> oldest first
      .map((r) => ({
        run_id: r.id,
        started_at: r.started_at,
        recall: r.metrics.recall,
        precision: r.metrics.precision,
        grounding_pass_rate: r.metrics.grounding_pass_rate,
      }));
    return { runs, trend };
  }

  async getRun(workspaceId: string, runId: string): Promise<EvalRunRecord> {
    const run = await this.deps.store.getRun(workspaceId, runId);
    if (!run) throw new NotFoundError('Eval run not found');
    return run;
  }

  dashboard(workspaceId: string): Promise<EvalDashboard> {
    return this.deps.store.dashboard(workspaceId, RECENT_RUNS_LIMIT);
  }

  /** Boot reaper (AC-43): runs left `running` by a dead process become `failed`. */
  reapStaleRuns(): Promise<number> {
    return this.deps.store.reapRunning(this.deps.now());
  }

  // ---- helpers -------------------------------------------------------------

  private async agent(workspaceId: string, agentId: string): Promise<EvalAgent> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  /** AC-22: 422 with `details.field = 'input_diff'`; returns the set of files in the diff. */
  private parseCaseDiff(text: string): Set<string> {
    const reason = checkDiffText(text, this.deps.parseDiff);
    if (reason) throw new ValidationError(reason, { field: 'input_diff' });
    return diffFiles(this.deps.parseDiff(text));
  }

  /** AC-16: every expectation file must be in the case's diff. */
  private checkExpectationFiles(expectations: EvalExpectation[], files: Set<string>): void {
    for (const e of expectations) {
      if (!files.has(e.file)) {
        throw new ValidationError(MSG.expectationFileNotInDiff(e.file), { field: 'expectations', file: e.file });
      }
    }
  }
}
