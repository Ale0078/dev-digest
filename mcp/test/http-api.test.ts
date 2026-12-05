import { describe, expect, it } from 'vitest';
import { HttpDevDigestApi } from '../src/adapters/http-api.js';
import { apiFailureMessage } from '../src/domain/messages.js';
import { fakeFetch } from './helpers/fake-fetch.js';

const cfg = { apiUrl: 'http://127.0.0.1:3001', httpTimeoutMs: 1000 };
const AGENT = { id: 'a1', name: 'G', description: 'd', provider: 'openai', model: 'm', enabled: true, system_prompt: 'SECRET', version: 1 };

describe('HttpDevDigestApi', () => {
  it('200 + valid body -> ok; unknown keys (system_prompt) are stripped', async () => {
    const { fn, calls } = fakeFetch(() => ({ body: [AGENT] }));
    const r = await new HttpDevDigestApi(cfg, fn).listAgents();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value[0]).not.toHaveProperty('system_prompt');
    expect(calls[0]?.url).toBe('http://127.0.0.1:3001/agents');
  });

  it('POST sends a JSON body with agentId', async () => {
    const { fn, calls } = fakeFetch(() => ({ body: { runs: [{ run_id: 'r', agent_id: 'a1', agent_name: 'G' }] } }));
    const r = await new HttpDevDigestApi(cfg, fn).startRun('pr 1', 'a1');
    expect(r.ok).toBe(true);
    expect(calls[0]?.url).toBe('http://127.0.0.1:3001/pulls/pr%201/review');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe('{"agentId":"a1"}');
  });

  it('a fetch TypeError (ECONNREFUSED) -> unreachable -> E1 with the URL and ./scripts/dev.sh', async () => {
    const { fn } = fakeFetch(() => new TypeError('fetch failed'));
    const r = await new HttpDevDigestApi(cfg, fn).listRepos();
    expect(r).toEqual({ ok: false, error: { kind: 'unreachable', url: 'http://127.0.0.1:3001' } });
    if (!r.ok) {
      const m = apiFailureMessage(r.error);
      expect(m).toContain('http://127.0.0.1:3001');
      expect(m).toContain('./scripts/dev.sh');
    }
  });

  it('a hung request hits the HTTP timeout -> unreachable', async () => {
    const hang = ((_u: string, init?: RequestInit) =>
      new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'TimeoutError'))))) as unknown as typeof fetch;
    const r = await new HttpDevDigestApi({ ...cfg, httpTimeoutMs: 20 }, hang).listRepos();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('unreachable');
  });

  it('403 forbidden_host -> E1h', async () => {
    const { fn } = fakeFetch(() => ({ status: 403, body: { error: { code: 'forbidden_host', message: 'Host not allowed' } } }));
    const r = await new HttpDevDigestApi(cfg, fn).listRepos();
    expect(r).toEqual({ ok: false, error: { kind: 'forbidden_host', url: cfg.apiUrl } });
    if (!r.ok) expect(apiFailureMessage(r.error)).toBe(
      'DevDigest API rejected the host in http://127.0.0.1:3001 (forbidden_host). Use http://127.0.0.1:3001 or add the hostname to API_ALLOWED_HOSTS in server/.env.',
    );
  });

  it('429 + retry-after: 12 -> http failure with retryAfter=12 (non-envelope body)', async () => {
    const { fn } = fakeFetch(() => ({ status: 429, body: { statusCode: 429, error: 'Too Many Requests', message: 'slow' }, headers: { 'retry-after': '12' } }));
    const r = await new HttpDevDigestApi(cfg, fn).startRun('p', 'a');
    expect(r).toMatchObject({ ok: false, error: { kind: 'http', status: 429, retryAfter: 12 } });
  });

  it('404 envelope -> http failure with code and message', async () => {
    const { fn } = fakeFetch(() => ({ status: 404, body: { error: { code: 'not_found', message: 'Pull request not found' } } }));
    const r = await new HttpDevDigestApi(cfg, fn).getPull('x');
    expect(r).toEqual({ ok: false, error: { kind: 'http', status: 404, code: 'not_found', message: 'Pull request not found' } });
    if (!r.ok) expect(apiFailureMessage(r.error)).toBe('DevDigest API error 404 not_found: Pull request not found.');
  });

  it('bad body shape -> bad_shape naming the route and the first issue path (E9)', async () => {
    const { fn } = fakeFetch(() => ({ body: [{ id: 'a1' }] }));
    const r = await new HttpDevDigestApi(cfg, fn).listAgents();
    expect(r).toMatchObject({ ok: false, error: { kind: 'bad_shape', method: 'GET', route: '/agents', issue: '0.name' } });
    if (!r.ok) expect(apiFailureMessage(r.error)).toBe(
      'DevDigest API returned an unexpected response for GET /agents (0.name); mcp/ may be out of date with the server. Check the server version.',
    );
  });

  it('an unknown run status is a bad_shape (E9) naming the field, not an endless poll', async () => {
    const run = { run_id: 'r', agent_id: 'a', agent_name: 'G', status: 'queued', error: null };
    const { fn } = fakeFetch(() => ({ body: [run] }));
    const r = await new HttpDevDigestApi(cfg, fn).listRuns('p1');
    expect(r).toMatchObject({ ok: false, error: { kind: 'bad_shape', route: '/pulls/p1/runs', issue: '0.status' } });
    const ok = fakeFetch(() => ({ body: ['running', 'done', 'failed', 'cancelled', null].map((status) => ({ ...run, status })) }));
    expect((await new HttpDevDigestApi(cfg, ok.fn).listRuns('p1')).ok).toBe(true);
  });

  it('a 200 with a non-JSON body -> bad_shape', async () => {
    const { fn } = fakeFetch(() => ({ text: '<html>' }));
    const r = await new HttpDevDigestApi(cfg, fn).listRepos();
    expect(r).toMatchObject({ ok: false, error: { kind: 'bad_shape' } });
  });

  it('PrMeta with a null id keeps number and maps id to null', async () => {
    const { fn } = fakeFetch(() => ({ body: [{ number: 7 }] }));
    const r = await new HttpDevDigestApi(cfg, fn).listPulls('r1');
    expect(r).toEqual({ ok: true, value: [{ id: null, number: 7 }] });
  });

  it('getBlast: valid body -> ok; a bad body -> bad_shape (E9) naming the field', async () => {
    const { blastMap } = await import('./helpers/fake-port.js');
    const ok = fakeFetch(() => ({ body: { ...blastMap(), limits: { max_callers_per_symbol: 20, bfs_depth: 2 }, extra: 1 } }));
    const r = await new HttpDevDigestApi(cfg, ok.fn).getBlast('pr 1');
    expect(r.ok).toBe(true);
    expect(ok.calls[0]?.url).toBe('http://127.0.0.1:3001/pulls/pr%201/blast');
    if (r.ok) expect(r.value).not.toHaveProperty('limits');

    const bad = fakeFetch(() => ({ body: { ...blastMap(), degraded: 'yes' } }));
    const b = await new HttpDevDigestApi(cfg, bad.fn).getBlast('p1');
    expect(b).toMatchObject({ ok: false, error: { kind: 'bad_shape', route: '/pulls/p1/blast', issue: 'degraded' } });
  });
});
