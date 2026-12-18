import { describe, it, expect, beforeEach } from 'vitest';
import type {
  CompletionRequest,
  CompletionResult,
  EvalCase,
  EvalCaseList,
  EvalDashboard,
  EvalExpectation,
  EvalMetrics,
  EvalRun,
  EvalRunRecord,
  EvalRunResult,
  LLMProvider,
  ModelInfo,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { ConfigError, ValidationError } from '../src/platform/errors.js';
import { EvalService } from '../src/modules/eval/service.js';
import type {
  CaseSnapshot,
  EvalAgent,
  EvalAgents,
  EvalStore,
  FindingSource,
  NewCase,
  StoredConfigSnapshot,
} from '../src/modules/eval/types.js';

// Covers: SPEC-03 AC-31 (snapshot isolation), AC-40/AC-41 (errored case, run status), AC-30 (case-only prompt),
// AC-42 (no key is a 4xx naming Settings), NFR-1 (one model call per case, scoring makes none).

const WS = 'ws-1';
const AGENT_ID = 'agent-1';
const NOW = new Date('2026-06-11T00:00:00Z');

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,3 +1,4 @@',
  ' line1',
  '+line2 new',
  ' line3',
  ' line4',
].join('\n');

const mustFindA: EvalExpectation = { kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 };

/** A review with one grounded finding on src/a.ts line 2. */
const REVIEW: Review = {
  verdict: 'comment',
  summary: 'ok',
  score: 70,
  findings: [
    {
      id: 'f1',
      severity: 'WARNING',
      category: 'bug',
      title: 'a finding',
      file: 'src/a.ts',
      start_line: 2,
      end_line: 2,
      rationale: 'because',
      confidence: 0.9,
    },
  ],
};

const caseSnapshot = (n: number): CaseSnapshot => ({
  case_id: `case-${n}`,
  name: `case ${n}`,
  input_diff: DIFF,
  pr_title: `PR ${n}`,
  pr_body: 'body',
  expectations: [mustFindA],
});

/** In-memory EvalStore: only what the service and the executor use is real. */
class FakeStore implements EvalStore {
  agentVersion = 3;
  liveCases: CaseSnapshot[] = [];
  runs: { id: string; snapshot: CaseSnapshot[]; config: StoredConfigSnapshot; status: string; metrics: EvalMetrics | null; costUsd: number | null }[] = [];
  results: EvalRunResult[] = [];
  private finishedResolvers: (() => void)[] = [];

  /** Resolves when the next run finishes. */
  finished(): Promise<void> {
    return new Promise((resolve) => this.finishedResolvers.push(resolve));
  }

  async countConfirmed(): Promise<number> {
    return this.liveCases.length;
  }
  async hasRunning(): Promise<boolean> {
    return this.runs.some((r) => r.status === 'running');
  }
  async createRun(_ws: string, _agent: string, config: StoredConfigSnapshot) {
    // The snapshot is a deep copy: later edits of the live cases never reach it.
    const snapshot = structuredClone(this.liveCases);
    const id = `run-${this.runs.length + 1}`;
    this.runs.push({ id, snapshot, config, status: 'running', metrics: null, costUsd: null });
    return { runId: id, snapshot };
  }
  failRecordOnCall: number | null = null;
  private recordCalls = 0;
  async recordResult(_runId: string, _position: number, result: EvalRunResult): Promise<void> {
    this.recordCalls += 1;
    if (this.recordCalls === this.failRecordOnCall) throw new Error('db write failed');
    this.results.push(result);
  }
  async finishRun(
    runId: string,
    outcome: { status: 'done' | 'partial' | 'failed'; metrics: EvalMetrics | null; costUsd: number | null },
  ): Promise<void> {
    const run = this.runs.find((r) => r.id === runId)!;
    run.status = outcome.status;
    run.metrics = outcome.metrics;
    run.costUsd = outcome.costUsd;
    this.finishedResolvers.splice(0).forEach((resolve) => resolve());
  }
  async reapRunning(): Promise<number> {
    return 0;
  }

  async listCases(): Promise<EvalCaseList> {
    throw new Error('not used');
  }
  async getCase(): Promise<EvalCase | null> {
    throw new Error('not used');
  }
  async insertCase(_ws: string, _input: NewCase): Promise<EvalCase> {
    throw new Error('not used');
  }
  async updateCase(): Promise<EvalCase | null> {
    throw new Error('not used');
  }
  async confirmCase(): Promise<EvalCase | null> {
    throw new Error('not used');
  }
  async deleteCase(): Promise<boolean> {
    throw new Error('not used');
  }
  async findingSource(): Promise<FindingSource | null> {
    throw new Error('not used');
  }
  async caseIdForFinding(): Promise<string | null> {
    throw new Error('not used');
  }
  async listRuns(): Promise<EvalRun[]> {
    throw new Error('not used');
  }
  async getRun(): Promise<EvalRunRecord | null> {
    throw new Error('not used');
  }
  async dashboard(): Promise<EvalDashboard> {
    throw new Error('not used');
  }
}

class FakeAgents implements EvalAgents {
  agent: EvalAgent = {
    id: AGENT_ID,
    name: 'Reviewer',
    provider: 'openai',
    model: 'gpt-test',
    systemPrompt: 'ORIGINAL PROMPT',
    strategy: 'single-pass',
    version: 3,
  };
  async getById(_ws: string, id: string): Promise<EvalAgent | undefined> {
    return id === this.agent.id ? this.agent : undefined;
  }
  async effectiveSkills() {
    return [{ id: 'sk-1', name: 'Skill', description: 'desc', body: 'BODY', version: 2 }];
  }
}

/** Wraps MockLLMProvider; can hold every call until `release()`, or fail on the n-th call. */
class ScriptedLLM implements LLMProvider {
  readonly id = 'openai' as const;
  readonly inner = new MockLLMProvider('openai', { structured: REVIEW });
  private gate: Promise<void> = Promise.resolve();
  private open: () => void = () => undefined;
  private n = 0;

  constructor(private opts: { failOnCall?: number; hold?: boolean } = {}) {
    if (opts.hold) this.gate = new Promise((resolve) => (this.open = resolve));
  }
  release(): void {
    this.open();
  }
  get calls() {
    return this.inner.calls;
  }
  async listModels(): Promise<ModelInfo[]> {
    return this.inner.listModels();
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    return this.inner.complete(req);
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.n += 1;
    await this.gate;
    if (this.n === this.opts.failOnCall) throw new Error('provider exploded');
    return this.inner.completeStructured(req);
  }
  async embed(texts: string[]): Promise<number[][]> {
    return this.inner.embed(texts);
  }
}

describe('eval run executor (through EvalService.startRun)', () => {
  let store: FakeStore;
  let agents: FakeAgents;

  const service = (llm: LLMProvider | Error) =>
    new EvalService({
      store,
      agents,
      parseDiff: parseUnifiedDiff,
      llm: async () => {
        if (llm instanceof Error) throw llm;
        return llm;
      },
      now: () => NOW,
    });

  beforeEach(() => {
    store = new FakeStore();
    agents = new FakeAgents();
    store.liveCases = [caseSnapshot(1), caseSnapshot(2), caseSnapshot(3)];
  });

  it('scores a run with the snapshot taken at start, not with later edits (AC-31)', async () => {
    // arrange: hold the model so the run is still in flight while we edit.
    const llm = new ScriptedLLM({ hold: true });
    const svc = service(llm);
    const finished = store.finished();
    // act
    await svc.startRun(WS, AGENT_ID);
    store.liveCases[0]!.expectations = [{ ...mustFindA, file: 'src/other.ts' }];
    agents.agent.systemPrompt = 'EDITED PROMPT';
    llm.release();
    await finished;
    const run = store.runs[0]!;
    const sentSystem = JSON.stringify((llm.calls[0]!.req as StructuredRequest<unknown>).messages);
    // Expected: the edited expectation of case 1 does not change its result; all three cases still pass.
    expect(store.results.map((r) => r.status)).toEqual(['passed', 'passed', 'passed']);
    // Expected: the run metrics come from the snapshot (recall 3/3), not the edited case.
    expect(run.metrics?.recall).toBe(1);
    // Expected: the prompt sent to the model is the one frozen at start.
    expect(sentSystem).toContain('ORIGINAL PROMPT');
    // Expected: the edited prompt never reaches the model.
    expect(sentSystem).not.toContain('EDITED PROMPT');
  });

  it('stores the configuration snapshot incl. skill versions at start (AC-28 data)', async () => {
    // arrange
    const finished = store.finished();
    // act
    await service(new ScriptedLLM()).startRun(WS, AGENT_ID);
    await finished;
    const config = store.runs[0]!.config;
    // Expected: the snapshot carries model, prompt version and each linked skill with its version.
    expect({ model: config.model, version: config.prompt_version, skills: config.skills.map((s) => [s.id, s.version]) }).toEqual({
      model: 'gpt-test',
      version: 3,
      skills: [['sk-1', 2]],
    });
  });

  it('makes exactly one model call per case and none for scoring (NFR-1)', async () => {
    // arrange
    const llm = new ScriptedLLM();
    const finished = store.finished();
    // act
    await service(llm).startRun(WS, AGENT_ID);
    await finished;
    const structured = llm.calls.filter((c) => c.method === 'completeStructured');
    // Expected: three cases make three structured review calls in single-pass mode.
    expect(structured).toHaveLength(3);
    // Expected: no other model call (no judge, no embedding) happens.
    expect(llm.calls).toHaveLength(3);
  });

  it('sends the case diff and PR text without repo-intel context (AC-30)', async () => {
    // arrange
    const llm = new ScriptedLLM();
    const finished = store.finished();
    // act
    await service(llm).startRun(WS, AGENT_ID);
    await finished;
    const prompt = JSON.stringify((llm.calls[0]!.req as StructuredRequest<unknown>).messages);
    // Expected: the prompt holds the case's frozen diff.
    expect(prompt).toContain('line2 new');
    // Expected: the prompt holds the case PR title in the task line.
    expect(prompt).toContain('PR 1');
    // Expected: no callers block is added.
    expect(prompt).not.toContain('Callers of changed symbols');
    // Expected: no repo skeleton block is added.
    expect(prompt).not.toContain('Repo skeleton');
  });

  it('records a failing case as error, scores the others and ends partial (AC-40, AC-41)', async () => {
    // arrange: the model fails on the 2nd call.
    const llm = new ScriptedLLM({ failOnCall: 2 });
    const finished = store.finished();
    // act
    await service(llm).startRun(WS, AGENT_ID);
    await finished;
    const run = store.runs[0]!;
    // Expected: cases 1 and 3 are scored and case 2 shows the error.
    expect(store.results.map((r) => r.status)).toEqual(['passed', 'error', 'passed']);
    // Expected: the error message of the provider is kept on the errored case.
    expect(store.results[1]?.error).toContain('provider exploded');
    // Expected: some errored and some scored ends the run as partial.
    expect(run.status).toBe('partial');
    // Expected: the errored case is outside the metrics (2 of 3 scored).
    expect(run.metrics?.cases_scored).toBe(2);
  });

  it('keeps going when one result cannot be stored and counts that case as error (AC-40)', async () => {
    // arrange: the store throws on the second of three results.
    store.failRecordOnCall = 2;
    const finished = store.finished();
    // act
    await service(new ScriptedLLM()).startRun(WS, AGENT_ID);
    await finished;
    const run = store.runs[0]!;
    // Expected: cases 1 and 3 are stored, the run is not failed.
    expect(store.results.map((r) => r.case_name)).toEqual(['case 1', 'case 3']);
    expect(run.status).toBe('partial');
    // Expected: the unstored case is counted as errored, not scored.
    expect(run.metrics?.cases_scored).toBe(2);
    expect(run.metrics?.cases_total).toBe(3);
  });

  it('turns a missing API key into a 4xx naming Settings and stores no run (AC-42)', async () => {
    // arrange
    const svc = service(new ConfigError('OPENAI_API_KEY is not configured'));
    // act
    const err = await svc.startRun(WS, AGENT_ID).catch((e: unknown) => e);
    // Expected: the error is a validation (422) error, not the 500 config error.
    expect(err).toBeInstanceOf(ValidationError);
    // Expected: the message tells the user where to add the key.
    expect((err as Error).message).toContain('Settings → API Keys');
    // Expected: no run row was created.
    expect(store.runs).toHaveLength(0);
  });

  it('rejects a run when there is no confirmed case (AC-33)', async () => {
    // arrange
    store.liveCases = [];
    // act
    const err = await service(new ScriptedLLM()).startRun(WS, AGENT_ID).catch((e: unknown) => e);
    // Expected: the request is rejected with the "No confirmed eval cases" message.
    expect((err as Error).message).toBe('No confirmed eval cases');
  });
});
