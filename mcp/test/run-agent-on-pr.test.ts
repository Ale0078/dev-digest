import { describe, expect, it } from 'vitest';
import { runAgentOnPr } from '../src/application/run-agent-on-pr.js';
import { makeRunAgentOnPrHandler, runAgentOnPrTool } from '../src/tools/run-agent-on-pr.js';
import { FakePort, finding, makeDeps, review } from './helpers/fake-port.js';

const input = { repo: 'acme/payments-api', pr: 482, agent: 'General Reviewer' };
const text = (r: { content: { type: string; text?: string }[] }) => r.content.map((c) => c.text ?? '').join('\n');

describe('runAgentOnPr use case', () => {
  it('calls in order: repos, agents, pulls, pull detail, POST {agentId: uuid}, polls, reviews', async () => {
    const p = new FakePort();
    const r = await runAgentOnPr(makeDeps(p), input);
    expect(r.ok).toBe(true);
    expect(p.calls).toEqual([
      'listRepos',
      'listAgents',
      'listPulls:r1',
      'getPull:pr-482',
      'startRun:pr-482:a1',
      'listRuns:pr-482',
      'listRuns:pr-482',
      'listRuns:pr-482',
      'listReviews:pr-482',
    ]);
  });

  it('running x2 -> done -> returns the review with that run_id (not another run of the same agent)', async () => {
    const p = new FakePort();
    p.reviews = [review({ id: 'other', run_id: 'run-0', summary: 'wrong one' }), review({ id: 'mine', run_id: 'run-1', summary: 'right one' })];
    const d = makeDeps(p);
    const r = await runAgentOnPr(d, input);
    expect(r).toMatchObject({ ok: true, value: { repo: 'acme/payments-api', pr: 482, run_id: 'run-1', summary: 'right one', verdict: 'request_changes', score: 41 } });
    expect(d.slept).toEqual([3000, 3000]);
  });

  it('retries the review read once when it is not visible yet, then E9', async () => {
    const p = new FakePort();
    p.reviews = [];
    const d = makeDeps(p);
    const r = await runAgentOnPr(d, input);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('unexpected response for GET /pulls/:id/reviews') });
    expect(p.calls.filter((c) => c.startsWith('listReviews'))).toHaveLength(2);
  });

  it('failed -> E8 with the run error', async () => {
    const p = new FakePort();
    p.runStatuses = ['running', 'failed'];
    p.runError = 'No API key for openai';
    expect(await runAgentOnPr(makeDeps(p), input)).toEqual({
      ok: false,
      error: "agent 'General Reviewer' run run-1 failed: No API key for openai. If the error mentions an API key or model, fix it in DevDigest Settings, then call run_agent_on_pr again.",
    });
  });

  it('cancelled -> E8c', async () => {
    const p = new FakePort();
    p.runStatuses = ['cancelled'];
    expect(await runAgentOnPr(makeDeps(p), input)).toEqual({
      ok: false,
      error: 'run run-1 was cancelled in DevDigest. Call run_agent_on_pr again to start a new run.',
    });
  });

  it('timeout -> E10 with the exact get_findings call', async () => {
    const p = new FakePort();
    p.runStatuses = ['running'];
    const r = await runAgentOnPr(makeDeps(p, { runTimeoutMs: 600_000, pollMs: 60_000 }), input);
    expect(r).toEqual({
      ok: false,
      error: "agent 'General Reviewer' is still running after 10 min (run run-1); it keeps running in DevDigest. Call get_findings(repo='acme/payments-api', pr=482, agent='General Reviewer') in a few minutes.",
    });
  });

  it('abort -> E11 and no cancel request (only the known port calls were made)', async () => {
    const p = new FakePort();
    p.runStatuses = ['running'];
    const ac = new AbortController();
    p.onPoll = (n) => { if (n === 1) ac.abort(); };
    const r = await runAgentOnPr(makeDeps(p), { ...input, signal: ac.signal });
    expect(r).toEqual({
      ok: false,
      error: "Stopped waiting (request cancelled); run run-1 keeps running in DevDigest. Call get_findings(repo='acme/payments-api', pr=482, agent='General Reviewer') later.",
    });
    expect(p.calls.every((c) => /^(listRepos|listAgents|listPulls|getPull|startRun|listRuns)/.test(c))).toBe(true);
    // the abort signal is forwarded to the port
    expect(p.signals.filter(Boolean).length).toBeGreaterThan(0);
  });

  it('already aborted before the first poll -> E11', async () => {
    const p = new FakePort();
    const ac = new AbortController();
    ac.abort();
    const r = await runAgentOnPr(makeDeps(p), { ...input, signal: ac.signal });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('Stopped waiting') });
  });

  it('progress is reported per poll, and only when a callback is given', async () => {
    const p = new FakePort();
    const seen: number[] = [];
    await runAgentOnPr(makeDeps(p), { ...input, onProgress: (x) => { seen.push(x.elapsedSec); } });
    expect(seen).toEqual([0, 3]);
  });

  it('429 on the POST -> E7 (uses retry-after, default 60)', async () => {
    const p = new FakePort();
    p.failures.startRun = [{ kind: 'http', status: 429, code: 'http_error', message: 'x', retryAfter: 12 }];
    expect(await runAgentOnPr(makeDeps(p), input)).toEqual({
      ok: false,
      error: 'DevDigest rate limit reached (max 10 review runs per minute). Wait 12s, then retry.',
    });
    p.failures.startRun = [{ kind: 'http', status: 429, code: 'http_error', message: 'x' }];
    expect(await runAgentOnPr(makeDeps(p), input)).toMatchObject({ error: expect.stringContaining('Wait 60s') });
  });

  it('429 on a poll backs off by retry-after and retries', async () => {
    const p = new FakePort();
    p.failures.listRuns = [{ kind: 'http', status: 429, code: 'http_error', message: 'x', retryAfter: 7 }];
    const d = makeDeps(p);
    const r = await runAgentOnPr(d, input);
    expect(r.ok).toBe(true);
    expect(d.slept[0]).toBe(7000);
  });

  it('other POST errors -> E4 with code and message', async () => {
    const p = new FakePort();
    p.failures.startRun = [{ kind: 'http', status: 400, code: 'bad_request', message: 'No PR files' }];
    expect(await runAgentOnPr(makeDeps(p), input)).toEqual({
      ok: false,
      error: 'DevDigest could not start the run: bad_request: No PR files.',
    });
  });

  it('a duplicate agent name stops before any POST (E6)', async () => {
    const p = new FakePort();
    const r = await runAgentOnPr(makeDeps(p), { ...input, agent: 'dup' });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('matches 2 agents (d1, d2)') });
    expect(p.calls.some((c) => c.startsWith('startRun'))).toBe(false);
  });
});

describe('run_agent_on_pr tool', () => {
  const mkCtx = (progressToken?: string | number) => {
    const sent: { method: string; params: Record<string, unknown> }[] = [];
    return {
      sent,
      ctx: {
        mcpReq: {
          signal: new AbortController().signal,
          _meta: progressToken === undefined ? undefined : { progressToken },
          notify: async (n: { method: 'notifications/progress'; params: Record<string, unknown> }) => { sent.push(n); },
        },
      },
    };
  };

  it('returns structuredContent matching the outputSchema plus the text mirror', async () => {
    const p = new FakePort();
    p.reviews = [review({ findings: [finding({ severity: 'CRITICAL', title: 'Hardcoded key' })] })];
    const { ctx } = mkCtx();
    const r = await makeRunAgentOnPrHandler(makeDeps(p))(input, ctx);
    expect(r.isError).toBeUndefined();
    expect(runAgentOnPrTool.config.outputSchema.safeParse(r.structuredContent).success).toBe(true);
    expect(text(r)).toContain('General Reviewer · request_changes · score 41 · 1 critical, 0 warning, 0 suggestion');
    expect(text(r)).toContain('- [CRITICAL] src/a.ts:10 Hardcoded key');
  });

  it('sends notifications/progress (strictly increasing) only when a progressToken is present', async () => {
    const withToken = mkCtx('tok');
    await makeRunAgentOnPrHandler(makeDeps(new FakePort()))(input, withToken.ctx);
    expect(withToken.sent.length).toBe(2);
    expect(withToken.sent.every((n) => n.method === 'notifications/progress' && n.params.progressToken === 'tok')).toBe(true);
    const progress = withToken.sent.map((n) => n.params.progress as number);
    expect(progress[1]).toBeGreaterThan(progress[0] as number);

    const noToken = mkCtx();
    await makeRunAgentOnPrHandler(makeDeps(new FakePort()))(input, noToken.ctx);
    expect(noToken.sent).toEqual([]);
  });

  it('a failure is isError text with no structuredContent', async () => {
    const p = new FakePort();
    p.runStatuses = ['failed'];
    p.runError = 'boom';
    const r = await makeRunAgentOnPrHandler(makeDeps(p))(input, mkCtx().ctx);
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(text(r)).toContain('failed: boom');
  });

  it('a 500-finding review stays under the size cap with a hint', async () => {
    const p = new FakePort();
    p.reviews = [review({ findings: Array.from({ length: 500 }, (_, i) => finding({ id: `${i}`, title: `T${i}`, rationale: 'r'.repeat(2000), file: `f${i}.ts` })) })];
    const r = await makeRunAgentOnPrHandler(makeDeps(p))(input, mkCtx().ctx);
    expect(JSON.stringify(r.structuredContent).length + text(r).length).toBeLessThanOrEqual(24_000);
    expect((r.structuredContent as { hint?: string }).hint).toMatch(/^Showing \d+ of 500 findings/);
  });
});
