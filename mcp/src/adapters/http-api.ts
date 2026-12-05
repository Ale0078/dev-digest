import { z } from 'zod';
import type { Config } from '../config.js';
import { err, ok, type ApiFailure, type Result } from '../domain/types.js';
import type { CallOptions, DevDigestPort } from '../ports.js';
import {
  ActiveRunSchema,
  AgentSchema,
  AnyObjectSchema,
  BlastRadiusSchema,
  ConventionSchema,
  ErrorEnvelopeSchema,
  PrMetaSchema,
  RepoSchema,
  ReviewSchema,
  RunStartSchema,
  RunSummarySchema,
} from './schemas.js';

type FetchFn = typeof fetch;
type HttpConfig = Pick<Config, 'apiUrl' | 'httpTimeoutMs'>;

/** `DevDigestPort` over `fetch`. Every JSON body goes through a local zod schema (C6). */
export class HttpDevDigestApi implements DevDigestPort {
  constructor(
    private readonly config: HttpConfig,
    private readonly fetchFn: FetchFn = fetch,
  ) {}

  listRepos(o?: CallOptions) {
    return this.request('GET', '/repos', z.array(RepoSchema), undefined, o);
  }
  listAgents(o?: CallOptions) {
    return this.request('GET', '/agents', z.array(AgentSchema), undefined, o);
  }
  listPulls(repoId: string, o?: CallOptions) {
    return this.request('GET', `/repos/${enc(repoId)}/pulls`, z.array(PrMetaSchema), undefined, o);
  }
  async getPull(prId: string, o?: CallOptions) {
    const r = await this.request('GET', `/pulls/${enc(prId)}`, AnyObjectSchema, undefined, o);
    return r.ok ? ok(null) : r;
  }
  startRun(prId: string, agentId: string, o?: CallOptions) {
    return this.request('POST', `/pulls/${enc(prId)}/review`, RunStartSchema, { agentId }, o);
  }
  listRuns(prId: string, o?: CallOptions) {
    return this.request('GET', `/pulls/${enc(prId)}/runs`, z.array(RunSummarySchema), undefined, o);
  }
  listActiveRuns(prId: string, o?: CallOptions) {
    return this.request('GET', `/pulls/${enc(prId)}/runs/active`, z.array(ActiveRunSchema), undefined, o);
  }
  listReviews(prId: string, o?: CallOptions) {
    return this.request('GET', `/pulls/${enc(prId)}/reviews`, z.array(ReviewSchema), undefined, o);
  }
  listConventions(repoId: string, o?: CallOptions) {
    return this.request('GET', `/repos/${enc(repoId)}/conventions`, z.array(ConventionSchema), undefined, o);
  }
  getBlast(prId: string, o?: CallOptions) {
    return this.request('GET', `/pulls/${enc(prId)}/blast`, BlastRadiusSchema, undefined, o);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    route: string,
    schema: z.ZodType<T>,
    body: unknown,
    o: CallOptions | undefined,
  ): Promise<Result<T, ApiFailure>> {
    const url = this.config.apiUrl;
    const timeout = AbortSignal.timeout(this.config.httpTimeoutMs);
    const signal = o?.signal ? AbortSignal.any([timeout, o.signal]) : timeout;

    let res: Response;
    try {
      res = await this.fetchFn(`${url}${route}`, {
        method,
        signal,
        headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return err({ kind: 'unreachable', url });
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const env = ErrorEnvelopeSchema.safeParse(json);
      const code = env.success ? env.data.error.code : 'http_error';
      if (res.status === 403 && code === 'forbidden_host') return err({ kind: 'forbidden_host', url });
      const retry = Number.parseInt(res.headers.get('retry-after') ?? '', 10);
      return err({
        kind: 'http',
        status: res.status,
        code,
        message: env.success ? env.data.error.message : res.statusText || 'request failed',
        ...(Number.isFinite(retry) ? { retryAfter: retry } : {}),
      });
    }

    if (json === undefined) return err({ kind: 'bad_shape', method, route, issue: 'response is not JSON' });
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return err({
        kind: 'bad_shape',
        method,
        route,
        issue: issue ? (issue.path.join('.') || '(root)') : '(root)',
      });
    }
    return ok(parsed.data);
  }
}

const enc = encodeURIComponent;
