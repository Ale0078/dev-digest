import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

/**
 * `pnpm verify:l06` smoke (SPEC-03 AC-85, AC-86): the migrations apply to a fresh
 * database and every eval route answers 2xx with a mock model. Skipped without Docker.
 */

const d = (await dockerAvailable()) ? describe : describe.skip;

const PATCH = '@@ -1,3 +1,4 @@\n line1\n+line2 new\n line3\n line4';
const DIFF = `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n${PATCH}`;
const REVIEW: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };

d('eval routes on a freshly migrated database (Testcontainers pg, mock LLM)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        secrets: new MockSecretsProvider({}),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => {
    const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });
    return { status: res.statusCode, body: res.json() as any };
  };

  it('every eval route gives a 2xx (AC-85, AC-86)', async () => {
    // arrange: an agent on the mocked provider, a PR with a stored patch and an accepted finding.
    const agent = await call('POST', '/agents', { name: 'Verify', provider: 'openai', model: 'm', system_prompt: 'p' });
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'verify', fullName: 'acme/verify' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId: ws!.id, repoId: repo!.id, number: 1, title: 'T', author: 'a', branch: 'b', base: 'main', headSha: 's', body: 'B' })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH });
    const [review] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId: ws!.id, prId: pr!.id, agentId: agent.body.id, kind: 'review' })
      .returning();
    const [finding] = await pg.handle.db
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'src/a.ts',
        startLine: 2,
        endLine: 2,
        severity: 'WARNING',
        category: 'bug',
        title: 'F',
        rationale: 'r',
        confidence: 0.9,
        acceptedAt: new Date('2026-06-11T00:00:00Z'),
      })
      .returning();
    const expectations = [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }];

    // act
    const fromFinding = await call('POST', `/findings/${finding!.id}/eval-case`, { name: 'from finding' });
    const manual = await call('POST', `/agents/${agent.body.id}/eval-cases`, {
      name: 'manual',
      input_diff: DIFF,
      pr_title: 'T',
      pr_body: '',
      expectations,
    });
    const list = await call('GET', `/agents/${agent.body.id}/eval-cases`);
    const one = await call('GET', `/eval-cases/${manual.body.id}`);
    const put = await call('PUT', `/eval-cases/${manual.body.id}`, { name: 'manual 2', expectations });
    const confirm = await call('POST', `/eval-cases/${manual.body.id}/confirm`);
    const start = await call('POST', `/agents/${agent.body.id}/eval-runs`);
    let run = await call('GET', `/eval-runs/${start.body.run_id}`);
    for (let i = 0; i < 200 && run.body.status === 'running'; i++) {
      await new Promise((r) => setTimeout(r, 25));
      run = await call('GET', `/eval-runs/${start.body.run_id}`);
    }
    const runs = await call('GET', `/agents/${agent.body.id}/eval-runs`);
    const dash = await call('GET', '/eval/dashboard');
    const del = await call('DELETE', `/eval-cases/${manual.body.id}`);
    const stored = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.body.id));

    // Expected: every eval route answers 2xx on the migrated schema.
    expect([fromFinding, manual, list, one, put, confirm, start, run, runs, dash, del].map((r) => r.status)).toEqual(
      Array(11).fill(200),
    );
    // Expected: the run reached a terminal status with the mock model.
    expect(run.body.status).toBe('done');
    // Expected: exactly one run was stored.
    expect(stored).toHaveLength(1);
  });
});
