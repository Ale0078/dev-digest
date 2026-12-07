import { err, ok, type ActiveRun, type Agent, type ApiFailure, type BlastMap, type Convention, type Finding, type PrMeta, type Repo, type Result, type Review, type RunStart, type RunSummary } from '../../src/domain/types.js';
import type { Deps } from '../../src/application/deps.js';
import type { CallOptions, DevDigestPort } from '../../src/ports.js';

export const finding = (over: Partial<Finding> = {}): Finding => ({
  id: 'f1',
  severity: 'WARNING',
  category: 'bug',
  title: 'A finding',
  file: 'src/a.ts',
  start_line: 10,
  end_line: 12,
  rationale: 'Because it breaks.',
  suggestion: null,
  confidence: 0.9,
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

export const review = (over: Partial<Review> = {}): Review => ({
  id: 'rev1',
  agent_id: 'a1',
  run_id: 'run-1',
  agent_name: 'General Reviewer',
  kind: 'review',
  verdict: 'request_changes',
  summary: 'Hardcoded secret.',
  score: 41,
  created_at: '2026-01-01T00:00:00Z',
  findings: [finding()],
  ...over,
});

export const blastMap = (over: Partial<BlastMap> = {}): BlastMap => ({
  changed_symbols: [
    { name: 'rateLimit', file: 'src/middleware/ratelimit.ts', kind: 'function' },
    { name: 'bucketKey', file: 'src/middleware/ratelimit.ts', kind: 'function' },
  ],
  downstream: [
    {
      symbol: 'rateLimit',
      callers: [
        { name: 'publicRouter', file: 'src/api/public/items.ts', line: 23, endpoints: ['GET /api/public/items'], crons: [] },
        { name: 'buildServer', file: 'src/server.ts', line: 88, endpoints: [], crons: [] },
      ],
      endpoints_affected: ['GET /api/public/items'],
      crons_affected: [],
    },
    {
      symbol: 'bucketKey',
      callers: [{ name: 'resetBuckets', file: 'src/jobs/reset-buckets.ts', line: 14, endpoints: [], crons: ['0 * * * *'] }],
      endpoints_affected: [],
      crons_affected: ['0 * * * *'],
    },
  ],
  summary: '2 changed symbols · 3 callers · 1 endpoint · 1 cron',
  stats: { symbols: 2, callers: 3, endpoints: 1, crons: 1 },
  degraded: false,
  reason: null,
  indexed_sha: '9f8e7d6c5b4a',
  ...over,
});

export const AGENTS: Agent[] = [
  { id: 'a1', name: 'General Reviewer', description: 'General review', provider: 'openai', model: 'gpt-4.1', enabled: true },
  { id: 'a2', name: 'Security Reviewer', description: 'Security', provider: 'openai', model: 'gpt-4.1', enabled: false },
  { id: 'd1', name: 'Dup', description: 'one', provider: 'openai', model: 'm', enabled: true },
  { id: 'd2', name: 'dup', description: 'two', provider: 'openai', model: 'm', enabled: true },
];

type Method = keyof DevDigestPort;

/** In-memory `DevDigestPort` with recorded calls and scripted failures. */
export class FakePort implements DevDigestPort {
  calls: string[] = [];
  signals: (AbortSignal | undefined)[] = [];
  repos: Repo[] = [{ id: 'r1', full_name: 'acme/payments-api' }];
  agents: Agent[] = AGENTS;
  pulls: PrMeta[] = [
    { id: 'pr-482', number: 482 },
    { id: 'pr-483', number: 483 },
  ];
  /** Status of run-1 per listRuns call; the last entry repeats. */
  runStatuses: NonNullable<RunSummary['status']>[] = ['running', 'running', 'done'];
  runError: string | null = null;
  reviews: Review[] = [review()];
  active: ActiveRun[] = [];
  conventions: Convention[] = [];
  blast: BlastMap = blastMap();
  /** method -> failures to return, consumed one per call. */
  failures: Partial<Record<Method, ApiFailure[]>> = {};
  private polls = 0;
  /** Run called on a startRun (to simulate an abort mid-flight). */
  onPoll?: (n: number) => void;

  private rec(m: Method, arg: string | undefined, o?: CallOptions): void {
    this.calls.push(arg === undefined ? m : `${m}:${arg}`);
    this.signals.push(o?.signal);
  }
  private fail<T>(m: Method): Result<T, ApiFailure> | undefined {
    const f = this.failures[m]?.shift();
    return f ? err(f) : undefined;
  }

  async listRepos(o?: CallOptions) {
    this.rec('listRepos', undefined, o);
    return this.fail<Repo[]>('listRepos') ?? ok(this.repos);
  }
  async listAgents(o?: CallOptions) {
    this.rec('listAgents', undefined, o);
    return this.fail<Agent[]>('listAgents') ?? ok(this.agents);
  }
  async listPulls(repoId: string, o?: CallOptions) {
    this.rec('listPulls', repoId, o);
    return this.fail<PrMeta[]>('listPulls') ?? ok(this.pulls);
  }
  async getPull(prId: string, o?: CallOptions) {
    this.rec('getPull', prId, o);
    return this.fail<null>('getPull') ?? ok(null);
  }
  async startRun(prId: string, agentId: string, o?: CallOptions) {
    this.rec('startRun', `${prId}:${agentId}`, o);
    return (
      this.fail<RunStart>('startRun') ??
      ok({ runs: [{ run_id: 'run-1', agent_id: agentId, agent_name: this.agents.find((a) => a.id === agentId)?.name ?? '?' }] })
    );
  }
  async listRuns(prId: string, o?: CallOptions) {
    this.rec('listRuns', prId, o);
    this.onPoll?.(this.polls);
    const f = this.fail<RunSummary[]>('listRuns');
    if (f) return f;
    const status = this.runStatuses[Math.min(this.polls, this.runStatuses.length - 1)] ?? 'running';
    this.polls += 1;
    return ok([{ run_id: 'run-1', agent_id: 'a1', agent_name: 'General Reviewer', status, error: this.runError }]);
  }
  async listActiveRuns(prId: string, o?: CallOptions) {
    this.rec('listActiveRuns', prId, o);
    return this.fail<ActiveRun[]>('listActiveRuns') ?? ok(this.active);
  }
  async listReviews(prId: string, o?: CallOptions) {
    this.rec('listReviews', prId, o);
    return this.fail<Review[]>('listReviews') ?? ok(this.reviews);
  }
  async listConventions(repoId: string, o?: CallOptions) {
    this.rec('listConventions', repoId, o);
    return this.fail<Convention[]>('listConventions') ?? ok(this.conventions);
  }
  async getBlast(prId: string, o?: CallOptions) {
    this.rec('getBlast', prId, o);
    return this.fail<BlastMap>('getBlast') ?? ok(this.blast);
  }
}

/** Deps with a virtual clock: `sleep` advances time instantly. */
export function makeDeps(port: FakePort, over: Partial<Deps['config']> = {}): Deps & { slept: number[]; logs: string[] } {
  let t = 0;
  const slept: number[] = [];
  const logs: string[] = [];
  return {
    port,
    config: { pollMs: 3000, runTimeoutMs: 600_000, ...over },
    sleep: async (ms) => {
      slept.push(ms);
      t += ms;
    },
    now: () => t,
    log: { info: (m) => logs.push(m), error: (m) => logs.push(m) },
    slept,
    logs,
  };
}
