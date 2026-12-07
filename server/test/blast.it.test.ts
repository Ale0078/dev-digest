import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { BlastRadius, PriorPrsResponse } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = (extra: NodeJS.ProcessEnv = {}) =>
  loadConfig({ ...process.env, NODE_ENV: 'test', ...extra } as NodeJS.ProcessEnv);

d('blast radius routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repoId: string;
  let pr482: string;
  let pr483: string;
  const llm = new MockLLMProvider('openai', {});

  const app = (extra: NodeJS.ProcessEnv = {}, github?: MockGitHubClient) =>
    buildApp({
      config: config(extra),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: '' }),
        llm: { openai: llm },
        ...(github ? { github: github } : {}),
      },
    });
  const getBlast = async (id: string, extra: NodeJS.ProcessEnv = {}) =>
    (await app(extra)).inject({ method: 'GET', url: `/pulls/${id}/blast` });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [repo] = await db.select().from(t.repos).where(eq(t.repos.fullName, 'acme/payments-api'));
    repoId = repo!.id;
    const prs = await db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, repoId));
    pr482 = prs.find((p) => p.number === 482)!.id;
    pr483 = prs.find((p) => p.number === 483)!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('seeded PR #482: grouped callers, endpoints and cron, contract-valid', async () => {
    const res = await getBlast(pr482);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(BlastRadius.safeParse(body).success).toBe(true);
    expect(body.stats).toEqual({ symbols: 2, callers: 5, endpoints: 2, crons: 1 });
    expect(body.degraded).toBe(false);
    expect(body.reason).toBeNull();
    expect(body.indexed_sha).toBe('9f8e7d6c5b4a');
    expect(body.downstream[0].symbol).toBe('rateLimit');
    expect(body.downstream[0].callers.length).toBeGreaterThanOrEqual(2);
    expect(body.downstream[0].endpoints_affected.length).toBeGreaterThanOrEqual(1);
    const items = body.downstream[0].callers.find((c: { file: string }) => c.file === 'src/api/public/items.ts');
    expect(items).toMatchObject({ name: 'publicRouter', line: 23, endpoints: ['GET /api/public/items'], crons: [] });
    const reset = body.downstream[1].callers.find((c: { file: string }) => c.file === 'src/jobs/reset-buckets.ts');
    expect(reset.crons).toEqual(['0 * * * *']);
    expect(reset.endpoints).toEqual([]);
  });

  it('never lists the declaring file among its own callers', async () => {
    const db = pg.handle.db;
    const decl = 'src/middleware/ratelimit.ts';
    // Give the declaring file a rank row so the SQL join cannot filter it out:
    // only the mapping's self-exclusion keeps it out of the callers.
    await db.insert(t.fileRank).values({ repoId, filePath: decl, pagerank: 0.9, hotness: 0, rank: 0.9, percentile: 99 });
    await db.insert(t.references).values({ repoId, fromPath: decl, toSymbol: 'rateLimit', line: 70, declFile: decl });
    try {
      const body = (await getBlast(pr482)).json();
      const files = body.downstream.flatMap((x: { callers: { file: string }[] }) => x.callers.map((c) => c.file));
      expect(files).not.toContain(decl);
      expect(body.stats.callers).toBe(5);
    } finally {
      await db.delete(t.fileRank).where(eq(t.fileRank.filePath, decl));
      await db.delete(t.references).where(eq(t.references.line, 70));
    }
  });

  it('partial index → degraded with index_partial', async () => {
    const db = pg.handle.db;
    await db.update(t.repoIndexState).set({ status: 'partial' }).where(eq(t.repoIndexState.repoId, repoId));
    try {
      const body = (await getBlast(pr482)).json();
      expect(body.degraded).toBe(true);
      expect(body.reason).toBe('index_partial');
      expect(body.stats.callers).toBe(5);
    } finally {
      await db.update(t.repoIndexState).set({ status: 'full' }).where(eq(t.repoIndexState.repoId, repoId));
    }
  });

  it('flag off → flag_off', async () => {
    const body = (await getBlast(pr482, { REPO_INTEL_ENABLED: 'false' })).json();
    expect(body).toMatchObject({ degraded: true, reason: 'flag_off' });
    expect(body.downstream).toEqual([]);
  });

  it('PR without declared symbols → empty, not degraded', async () => {
    const body = (await getBlast(pr483)).json();
    expect(body.downstream).toEqual([]);
    expect(body.degraded).toBe(false);
    expect(body.stats.callers).toBe(0);
  });

  it('unknown PR → 404 not_found', async () => {
    const res = await getBlast(crypto.randomUUID());
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it('prior-prs: excludes the current PR, newest first', async () => {
    const github = new MockGitHubClient({
      priorPulls: [
        { number: 400, title: 'old', mergedAt: '2026-01-01T00:00:00Z', author: 'a', files: ['src/middleware/ratelimit.ts'] },
        { number: 482, title: 'self', mergedAt: '2026-05-01T00:00:00Z', author: 'b', files: ['src/config.ts'] },
        { number: 450, title: 'newer', mergedAt: '2026-03-01T00:00:00Z', author: 'c', files: ['src/config.ts'] },
      ],
    });
    const res = await (await app({}, github)).inject({ method: 'GET', url: `/pulls/${pr482}/prior-prs` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(PriorPrsResponse.safeParse(body).success).toBe(true);
    expect(body.unavailable_reason).toBeNull();
    expect(body.history.map((h: { pr_number: number }) => h.pr_number)).toEqual([450, 400]);
  });

  it('prior-prs: GitHub failure degrades to 200 github_error', async () => {
    const github = new MockGitHubClient({ priorPullsError: new Error('boom') });
    const res = await (await app({}, github)).inject({ method: 'GET', url: `/pulls/${pr482}/prior-prs` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ history: [], unavailable_reason: 'github_error' });
  });
});
