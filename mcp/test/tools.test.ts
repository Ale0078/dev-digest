import { describe, expect, it } from 'vitest';
import { makeGetBlastRadiusHandler } from '../src/tools/get-blast-radius.js';
import { getConventionsTool, makeGetConventionsHandler } from '../src/tools/get-conventions.js';
import { getFindingsTool, makeGetFindingsHandler } from '../src/tools/get-findings.js';
import { makeListAgentsHandler } from '../src/tools/list-agents.js';
import { FakePort, blastMap, finding, makeDeps, review } from './helpers/fake-port.js';

const ctx = { mcpReq: { signal: new AbortController().signal } };
const text = (r: { content: { type: string; text?: string }[] }) => r.content.map((c) => c.text ?? '').join('\n');
const base = { repo: 'acme/payments-api', pr: 482, min_severity: 'SUGGESTION', limit: 20, response_format: 'concise' } as const;

describe('list_agents', () => {
  it('lists name, id, provider/model, enabled and never the system prompt', async () => {
    const p = new FakePort();
    (p.agents[0] as unknown as Record<string, unknown>).system_prompt = 'TOP SECRET PROMPT';
    const r = await makeListAgentsHandler(makeDeps(p))({}, ctx);
    expect(text(r)).toContain('General Reviewer · a1 · openai/gpt-4.1 · enabled — General review');
    expect(text(r)).toContain('Security Reviewer · a2 · openai/gpt-4.1 · disabled');
    expect(text(r)).not.toContain('SECRET');
    expect(r.isError).toBeUndefined();
  });
  it('an empty list is guidance, not an error', async () => {
    const p = new FakePort();
    p.agents = [];
    const r = await makeListAgentsHandler(makeDeps(p))({}, ctx);
    expect(r.isError).toBeUndefined();
    expect(text(r)).toBe('No agents configured. Create one in the DevDigest UI (Agents).');
  });
  it('a huge agent list is capped with a "Showing n of m agents" notice (C13)', async () => {
    const p = new FakePort();
    p.agents = Array.from({ length: 400 }, (_, i) => ({ id: `id-${i}`, name: `Agent ${i} ${'n'.repeat(60)}`, description: 'd'.repeat(200), provider: 'openai', model: 'm', enabled: true }));
    const t = text(await makeListAgentsHandler(makeDeps(p))({}, ctx));
    expect(t.length).toBeLessThanOrEqual(24_000);
    expect(t).toMatch(/Showing \d+ of 400 agents/);
  });
  it('API down -> isError with E1', async () => {
    const p = new FakePort();
    p.failures.listAgents = [{ kind: 'unreachable', url: 'http://127.0.0.1:3001' }];
    const r = await makeListAgentsHandler(makeDeps(p))({}, ctx);
    expect(r.isError).toBe(true);
    expect(text(r)).toBe('DevDigest API is not reachable at http://127.0.0.1:3001. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.');
  });
});

describe('get_conventions', () => {
  const conv = (o: object) => ({ id: 'c', rule: 'Use zod', evidence_path: 'src/a.ts', evidence_line_start: 3, evidence_line_end: 9, accepted: true, ...o });
  it('hides pending rules by default and shows them (marked) with the flag', async () => {
    const p = new FakePort();
    p.conventions = [conv({ id: '1', rule: 'Accepted rule' }), conv({ id: '2', rule: 'Pending rule', accepted: false })];
    const h = makeGetConventionsHandler(makeDeps(p));
    expect(text(await h({ repo: 'acme/payments-api', include_pending: false }, ctx))).toBe('- Accepted rule (src/a.ts:3-9)');
    expect(text(await h({ repo: 'acme/payments-api', include_pending: true }, ctx))).toBe(
      '- Accepted rule (src/a.ts:3-9)\n- [pending] Pending rule (src/a.ts:3-9)',
    );
  });
  it('an empty result is forward text (with the pending count), not isError', async () => {
    const p = new FakePort();
    p.conventions = [conv({ accepted: false })];
    const r = await makeGetConventionsHandler(makeDeps(p))({ repo: 'acme/payments-api', include_pending: false }, ctx);
    expect(r.isError).toBeUndefined();
    expect(text(r)).toBe(
      'No accepted conventions for acme/payments-api. Extract them in the DevDigest UI (repo → Conventions); extraction makes one LLM call. (1 pending; pass include_pending=true)',
    );
  });
  it('unknown repo -> E2 as isError', async () => {
    const r = await makeGetConventionsHandler(makeDeps(new FakePort()))({ repo: 'x/y', include_pending: false }, ctx);
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("repo 'x/y' is not added to DevDigest");
  });
  it('a long list is capped with a notice', async () => {
    const p = new FakePort();
    p.conventions = Array.from({ length: 600 }, (_, i) => conv({ id: `${i}`, rule: `Rule ${i} ${'x'.repeat(100)}` }));
    const t = text(await makeGetConventionsHandler(makeDeps(p))({ repo: 'acme/payments-api', include_pending: false }, ctx));
    expect(t.length).toBeLessThanOrEqual(24_000);
    expect(t).toMatch(/Showing \d+ of 600 conventions/);
  });
});

describe('get_blast_radius', () => {
  const run = (p: FakePort, args = { repo: 'acme/payments-api', pr: 482 }) =>
    makeGetBlastRadiusHandler(makeDeps(p))(args, ctx);

  it('returns the API map unchanged as structuredContent plus a text mirror', async () => {
    const p = new FakePort();
    const r = await run(p);
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ repo: 'acme/payments-api', pr: 482, omitted: 0, stats: { callers: 3 } });
    expect((r.structuredContent as { downstream: unknown }).downstream).toEqual(blastMap().downstream);
    expect(text(r)).toContain('- rateLimit (2 callers): src/api/public/items.ts:23 publicRouter, src/server.ts:88 buildServer; endpoints: GET /api/public/items');
    expect(p.calls).toContain('getBlast:pr-482');
  });

  it('unknown PR -> E3 isError, no blast call', async () => {
    const p = new FakePort();
    const r = await run(p, { repo: 'acme/payments-api', pr: 999 });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('PR #999 is not imported for acme/payments-api');
    expect(p.calls.some((c) => c.startsWith('getBlast'))).toBe(false);
  });

  it('unknown repo -> E2 isError', async () => {
    const r = await run(new FakePort(), { repo: 'nope/nope', pr: 1 });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("repo 'nope/nope' is not added to DevDigest");
  });

  it('API failure -> forward-leading isError', async () => {
    const p = new FakePort();
    p.failures.getBlast = [{ kind: 'http', status: 404, code: 'not_found', message: 'Pull request not found' }];
    const r = await run(p);
    expect(r.isError).toBe(true);
    expect(text(r)).toBe('DevDigest API error 404 not_found: Pull request not found.');
  });
});

describe('get_findings', () => {
  const run = (p: FakePort, args: Partial<Parameters<ReturnType<typeof makeGetFindingsHandler>>[0]> = {}) =>
    makeGetFindingsHandler(makeDeps(p))({ ...base, ...args }, ctx);

  it('returns the latest review per agent over kind=review, validates against the outputSchema, mirrors text', async () => {
    const p = new FakePort();
    p.reviews = [
      review({ id: 'new', run_id: 'r-new', findings: [finding({ severity: 'CRITICAL', title: 'Newer' })] }),
      review({ id: 'sum', kind: 'summary', agent_id: 'a1' }),
      review({ id: 'sec', agent_id: 'a2', agent_name: 'Security Reviewer', run_id: 'r-sec', findings: [] }),
      review({ id: 'old', run_id: 'r-old', findings: [finding({ title: 'Older' })] }),
    ];
    const r = await run(p);
    const sc = r.structuredContent as { reviews: { run_id: string }[]; running: string[] };
    expect(sc.reviews.map((x) => x.run_id)).toEqual(['r-new', 'r-sec']);
    expect(getFindingsTool.config.outputSchema.safeParse(r.structuredContent).success).toBe(true);
    expect(text(r)).toContain('- [CRITICAL] src/a.ts:10 Newer');
    expect(text(r)).not.toContain('Older');
  });

  it('agent filter (by name) and min_severity/limit apply', async () => {
    const p = new FakePort();
    p.reviews = [review({ findings: [finding({ id: '1', severity: 'CRITICAL' }), finding({ id: '2', severity: 'SUGGESTION' })] }), review({ id: 's', agent_id: 'a2', agent_name: 'Security Reviewer', run_id: 'r2' })];
    const r = await run(p, { agent: 'security reviewer', min_severity: 'WARNING' });
    const sc = r.structuredContent as { reviews: { agent: string }[] };
    expect(sc.reviews.map((x) => x.agent)).toEqual(['Security Reviewer']);
    const r2 = await run(p, { agent: 'General Reviewer', min_severity: 'WARNING' });
    expect((r2.structuredContent as { reviews: { findings: unknown[]; omitted: number }[] }).reviews[0]?.findings).toHaveLength(1);
  });

  it('lists agents running now', async () => {
    const p = new FakePort();
    p.active = [{ run_id: 'r9', agent_id: 'a2', agent_name: 'Security Reviewer' }];
    expect((await run(p)).structuredContent).toMatchObject({ running: ['Security Reviewer'] });
  });

  it('no completed review -> E12 (with who is running)', async () => {
    const p = new FakePort();
    p.reviews = [];
    p.active = [{ run_id: 'r9', agent_id: 'a2', agent_name: 'Security Reviewer' }];
    const r = await run(p);
    expect(r.isError).toBe(true);
    expect(text(r)).toBe(
      "No completed review for acme/payments-api#482; running now: Security Reviewer. Call run_agent_on_pr(repo='acme/payments-api', pr=482, agent=…) to create one.",
    );
    p.active = [];
    expect(text(await run(p, { agent: 'General Reviewer' }))).toBe(
      "No completed review for acme/payments-api#482 by agent 'General Reviewer'. Call run_agent_on_pr(repo='acme/payments-api', pr=482, agent=…) to create one.",
    );
  });

  it('unknown agent -> E5; unknown repo -> E2; missing PR -> E3 (no review lookup happens)', async () => {
    const p = new FakePort();
    expect(text(await run(p, { agent: 'nope' }))).toContain("agent 'nope' not found; call list_agents");
    expect(text(await run(p, { repo: 'x/y' }))).toContain("repo 'x/y' is not added");
    expect(text(await run(p, { pr: 1 }))).toContain('PR #1 is not imported for acme/payments-api');
  });

  it('a bad API shape -> E9 as isError', async () => {
    const p = new FakePort();
    p.failures.listReviews = [{ kind: 'bad_shape', method: 'GET', route: '/pulls/:id/reviews', issue: '0.verdict' }];
    expect(text(await run(p))).toContain('unexpected response for GET /pulls/:id/reviews (0.verdict)');
  });

  it('the input schema applies defaults and limits', () => {
    const s = getFindingsTool.config.inputSchema;
    expect(s.parse({ repo: 'a/b', pr: 1 })).toEqual({ repo: 'a/b', pr: 1, min_severity: 'SUGGESTION', limit: 20, response_format: 'concise' });
    expect(s.safeParse({ repo: 'a/b', pr: 1, limit: 51 }).success).toBe(false);
    expect(s.safeParse({ repo: 'not a repo', pr: 1 }).success).toBe(false);
    expect(getConventionsTool.config.inputSchema.parse({ repo: 'a/b' }).include_pending).toBe(false);
  });
});
