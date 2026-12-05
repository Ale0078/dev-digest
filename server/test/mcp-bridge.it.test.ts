import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync } from 'node:fs';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import type { Review } from '@devdigest/shared';

/**
 * Bridge test for the `devdigest_mcp` package (mcp/): the real compiled stdio server
 * talks raw JSON-RPC to a real Fastify API (mock LLM) on a throwaway Postgres.
 * Skipped when Docker is down or `mcp/dist` is not built (`cd mcp && npm run build`).
 * mcp/ is imported by path only as a spawned process; no code is shared.
 */
const MCP_ENTRY = path.resolve(__dirname, '../../mcp/dist/index.js');
const canRun = (await dockerAvailable()) && existsSync(MCP_ENTRY);
const d = canRun ? describe : describe.skip;

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

/** Minimal JSON-RPC 2.0 client over a child process's stdio. */
function rpcClient(child: ChildProcessWithoutNullStreams) {
  let buf = '';
  const lines: string[] = [];
  const waiting = new Map<number, (m: any) => void>();
  child.stdout.on('data', (b: Buffer) => {
    buf += b.toString();
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      lines.push(line);
      const m = JSON.parse(line);
      if (m.id !== undefined) waiting.get(m.id)?.(m);
    }
  });
  let seq = 0;
  return {
    lines,
    request(method: string, params: object): Promise<any> {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout: ${method}`)), 60_000);
        waiting.set(id, (m) => {
          clearTimeout(timer);
          resolve(m);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    notify(method: string) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`);
    },
  };
}

d('MCP bridge: compiled mcp/ stdio server <-> real API (Testcontainers pg, mock LLM)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let child: ChildProcessWithoutNullStreams;
  let rpc: ReturnType<typeof rpcClient>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'bridge-api', fullName: 'acme/bridge-api' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: 'Add rate limiting.',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });

    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW_FIXTURE }) },
      },
    });
    // The seeded agents use openrouter; add one on the mocked provider.
    const created = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: 'Bridge Reviewer', provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' },
    });
    expect(created.statusCode).toBe(201);

    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as { port: number };

    child = spawn(process.execPath, [MCP_ENTRY], {
      env: { ...process.env, DEVDIGEST_API_URL: `http://127.0.0.1:${port}`, DEVDIGEST_MCP_POLL_MS: '500' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    rpc = rpcClient(child);
    const init = await rpc.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'bridge-test', version: '0' },
    });
    expect(init.result.serverInfo.name).toBe('devdigest_mcp');
    rpc.notify('notifications/initialized');
  });

  afterAll(async () => {
    child?.stdin.end();
    await app?.close();
    await pg?.stop();
  });

  const call = async (name: string, args: object) => (await rpc.request('tools/call', { name, arguments: args })).result;

  it('list_agents shows the agents and never a system prompt', async () => {
    const r = await call('list_agents', {});
    expect(r.isError).toBeFalsy();
    const text = r.content[0].text as string;
    expect(text).toContain('Bridge Reviewer');
    expect(text).toContain('General Reviewer');
    expect(text).not.toContain('system_prompt');
  });

  it('run_agent_on_pr waits for the run and returns the grounded review; get_findings returns the same', async () => {
    const run = await call('run_agent_on_pr', { repo: 'acme/bridge-api', pr: 482, agent: 'Bridge Reviewer' });
    expect(run.isError).toBeFalsy();
    expect(run.structuredContent).toMatchObject({ repo: 'acme/bridge-api', pr: 482, verdict: 'request_changes', agent: 'Bridge Reviewer' });
    expect(run.structuredContent.findings).toHaveLength(1);
    expect(run.structuredContent.findings[0]).toMatchObject({ severity: 'CRITICAL', file: 'src/config.ts', line: 11 });

    const got = await call('get_findings', { repo: 'ACME/Bridge-API', pr: 482 });
    expect(got.isError).toBeFalsy();
    const review = got.structuredContent.reviews.find((r: { run_id: string }) => r.run_id === run.structuredContent.run_id);
    expect(review).toMatchObject({ verdict: 'request_changes', score: run.structuredContent.score });
    expect(review.findings).toEqual(run.structuredContent.findings);
    expect(got.structuredContent.running).toEqual([]);
  });

  it('get_blast_radius returns the same downstream map as GET /pulls/:id/blast (the UI)', async () => {
    const [seeded] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.fullName, 'acme/payments-api'));
    const prs = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, seeded!.id));
    const pr482 = prs.find((p) => p.number === 482)!;
    const api = (await app.inject({ method: 'GET', url: `/pulls/${pr482.id}/blast` })).json();
    expect(api.downstream.length).toBeGreaterThan(0);

    const r = await call('get_blast_radius', { repo: 'acme/payments-api', pr: 482 });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.downstream).toEqual(api.downstream);
    expect(r.structuredContent.stats).toEqual(api.stats);
    expect(r.content[0].text).toContain('src/api/public/items.ts:23');
  });

  it('errors are forward-leading isError results (unknown repo, unknown agent, missing PR)', async () => {
    expect((await call('get_findings', { repo: 'nope/none', pr: 1 })).content[0].text).toContain("repo 'nope/none' is not added to DevDigest");
    expect((await call('run_agent_on_pr', { repo: 'acme/bridge-api', pr: 482, agent: 'Nobody' })).content[0].text).toContain("agent 'Nobody' not found");
    expect((await call('get_findings', { repo: 'acme/bridge-api', pr: 999 })).content[0].text).toContain('PR #999 is not imported');
  });

  it('stdout carried JSON-RPC only', () => {
    expect(rpc.lines.length).toBeGreaterThan(0);
    for (const l of rpc.lines) expect(JSON.parse(l).jsonrpc).toBe('2.0');
  });
});
