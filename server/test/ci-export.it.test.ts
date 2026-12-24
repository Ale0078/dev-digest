import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { unzipSync, strFromU8 } from 'fflate';
import type { FastifyInstance } from 'fastify';
import type { CiExport, CiPreview } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import { GitHubError } from '../src/platform/errors.js';
import * as t from '../src/db/schema.js';
import { FakeGitHubCi } from './helpers/fake-github-ci.js';

/**
 * SPEC-04 Export to CI: preview, open a PR, zip, over a real Postgres + the real Fastify app,
 * with a GitHub fake that records every call. No LLM is ever called (NFR-4).
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const SECRET = 'ghp_SUPER_SECRET_TOKEN_VALUE';
const RUNNER_TEXT = '// built runner bundle\nconsole.log("runner");\n';

d('SPEC-04 export to CI (Testcontainers pg, GitHub fake)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let gh: FakeGitHubCi;
  const runner: { text: string | null } = { text: RUNNER_TEXT };
  const llm = new MockLLMProvider('openai');
  const logCalls: string[] = [];
  let agentA: string;
  let agentB: string;
  let agentOpenAi: string;
  let repoMain: string;
  let repoTwo: string;

  const db = () => pg.handle.db;

  async function makeAgent(name: string, provider: 'openrouter' | 'openai' = 'openrouter', skills = 0) {
    const [a] = await db()
      .insert(t.agents)
      .values({ workspaceId, name, provider, model: 'm/x', systemPrompt: `Prompt of ${name}`, ciFailOn: 'warning' })
      .returning();
    for (let i = 0; i < skills; i += 1) {
      const [s] = await db()
        .insert(t.skills)
        .values({ workspaceId, name: `${name} skill ${i}`, description: 'd', type: 'custom', source: 'manual', body: 'body' })
        .returning();
      await db().insert(t.agentSkills).values({ agentId: a!.id, skillId: s!.id, order: i });
    }
    return a!.id;
  }

  async function makeRepo(fullName: string) {
    const [owner, name] = fullName.split('/') as [string, string];
    const [r] = await db()
      .insert(t.repos)
      .values({ workspaceId, owner, name, fullName, defaultBranch: 'main' })
      .returning();
    return r!.id;
  }

  const post = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload: payload as object });
  const body = (repo: string, over: Record<string, unknown> = {}) => ({ repo, ...over });

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    gh = new FakeGitHubCi();
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        github: gh,
        embedder: new MockEmbedder(),
        git: new MockGitClient(),
        secrets: new MockSecretsProvider({ GITHUB_TOKEN: SECRET, OPENROUTER_API_KEY: 'sk-or-SECRET' }),
        llm: { openai: llm, openrouter: llm },
        runnerBundle: { read: async () => runner.text },
      },
    });
    for (const level of ['info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(app.log, level).mockImplementation(((...args: unknown[]) => {
        logCalls.push(JSON.stringify(args));
      }) as never);
    }
    agentA = await makeAgent('Agent A', 'openrouter', 2);
    agentB = await makeAgent('Agent B');
    agentOpenAi = await makeAgent('Agent OpenAI', 'openai');
    repoMain = 'acme/payments-api';
    await makeRepo('acme/second');
    repoTwo = 'acme/second';
    await makeRepo('acme/third');
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  beforeEach(async () => {
    gh.calls = [];
    gh.commits = [];
    gh.prs = [];
    gh.openPrs.clear();
    gh.basePaths = [];
    gh.branchPaths = null;
    gh.defaultBranch = 'main';
    gh.clearFailures();
    runner.text = RUNNER_TEXT;
    await db().delete(t.ciInstallations);
  });

  it('AC-4: a repository outside the workspace is a 404 on preview, export and zip, with zero GitHub calls', async () => {
    for (const url of [`/agents/${agentA}/ci/preview`, `/agents/${agentA}/export-ci`, `/agents/${agentA}/export-ci/zip`]) {
      const res = await post(url, body('nobody/nothing'));
      // Expected: not_found, never a GitHub round trip.
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
    expect(gh.calls).toEqual([]);
  });

  it('AC-5: an agent on another provider gets ci_provider_unsupported', async () => {
    const res = await post(`/agents/${agentOpenAi}/ci/preview`, body(repoMain));
    // Expected: 422 with the stable code, no GitHub call.
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('ci_provider_unsupported');
    expect(gh.calls).toEqual([]);
  });

  it('AC-6 withdrawn / EC-5: agent B on the repository of agent A is allowed and writes only its own paths', async () => {
    expect((await post(`/agents/${agentA}/export-ci`, body(repoMain))).statusCode).toBe(200);
    gh.commits = [];
    for (const url of [`/agents/${agentB}/ci/preview`, `/agents/${agentB}/export-ci`, `/agents/${agentB}/export-ci/zip`]) {
      // Expected: 200 on all three entry points.
      expect((await post(url, body(repoMain))).statusCode).toBe(200);
    }
    // Expected: B's commit holds only B's folder, the shared runner and B's workflow, on B's branch.
    expect(gh.commits).toHaveLength(1);
    expect(gh.commits[0]!.branch).toBe('devdigest/ci-agent-b');
    expect(gh.commits[0]!.files.map((f) => f.path).sort()).toEqual([
      '.devdigest/agent-b/agents/agent-b.yaml',
      '.devdigest/agent-b/memory.jsonl',
      '.devdigest/runner/index.js',
      '.github/workflows/devdigest-agent-b.yml',
    ]);
    // Expected: one installation per agent.
    expect(await db().select().from(t.ciInstallations)).toHaveLength(2);
  });

  it('AC-20: with no built runner every entry point answers 409 ci_runner_unavailable', async () => {
    runner.text = null;
    const res = await post(`/agents/${agentA}/ci/preview`, body(repoMain));
    // Expected: the stable code and the build hint.
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('ci_runner_unavailable');
    expect(res.json().error.message).toContain('npm run build');
    expect(gh.calls).toEqual([]);
  });

  it('AC-22: a 65 KB workflow is a 422 and makes no GitHub call', async () => {
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain, { workflow: 'x'.repeat(65_537) }));
    // Expected: rejected by the route schema.
    expect(res.statusCode).toBe(422);
    expect(gh.calls).toEqual([]);
  });

  it('AC-16: preview of an agent with 2 enabled skills lists 6 files, empty memory, and writes nothing', async () => {
    const res = await post(`/agents/${agentA}/ci/preview`, body(repoMain));
    const preview = res.json() as CiPreview;
    // Expected: manifest + 2 skills + memory + runner + workflow.
    expect(res.statusCode).toBe(200);
    expect(preview.files).toHaveLength(6);
    expect(preview.files.find((f) => f.path.endsWith('memory.jsonl'))?.contents).toBe('');
    expect(preview.files.find((f) => f.path.endsWith('index.js'))?.contents).toBe(RUNNER_TEXT);
    // Expected: no GitHub call and no installation row.
    expect(gh.calls).toEqual([]);
    expect(await db().select().from(t.ciInstallations)).toHaveLength(0);
  });

  it('AC-35/36: one commit on devdigest/ci-agent-a from a non-main default branch, then a PR with the fixed title', async () => {
    gh.defaultBranch = 'develop';
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain, { post_as: 'pr_comment' }));
    const out = res.json() as CiExport;
    // Expected: 200 and the new PR url.
    expect(res.statusCode).toBe(200);
    expect(out.pr_url).toBe(gh.openPrs.get('devdigest/ci-agent-a')?.url);
    // Expected: exactly one commit, on devdigest/ci-agent-a, based on the default branch, with all files.
    expect(gh.commits).toHaveLength(1);
    expect(gh.commits[0]).toMatchObject({ branch: 'devdigest/ci-agent-a', base: 'develop', resetToBase: true });
    expect(gh.commits[0]!.files.map((f) => f.path)).toEqual(out.files.map((f) => f.path));
    // Expected: one PR from devdigest/ci-agent-a into develop.
    expect(gh.prs).toEqual([
      expect.objectContaining({ title: 'Add DevDigest CI review', head: 'devdigest/ci-agent-a', base: 'develop' }),
    ]);
    // Expected: the installation records the choices.
    expect(out.installation).toMatchObject({ repo: repoMain, post_as: 'pr_comment', pr_url: out.pr_url, ci_fail_on: 'warning' });
  });

  it("AC-37: with the agent's PR open the commit is added without resetting; another agent's PR is untouched", async () => {
    gh.openPrs.set('devdigest/ci-agent-a', { url: 'https://github.com/acme/payments-api/pull/77' });
    gh.openPrs.set('devdigest/ci-agent-b', { url: 'https://github.com/acme/payments-api/pull/78' });
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: A's own PR url is returned.
    expect(res.json().pr_url).toBe('https://github.com/acme/payments-api/pull/77');
    // Expected: a commit on top of A's branch, no PR opened, B's entry unchanged.
    expect(gh.commits[0]!.resetToBase).toBe(false);
    expect(gh.prs).toHaveLength(0);
    expect(gh.openPrs.get('devdigest/ci-agent-b')?.url).toBe('https://github.com/acme/payments-api/pull/78');
  });

  it('AC-38: a branch without an open PR is rebuilt from the default branch (resetToBase)', async () => {
    gh.openPrs.clear();
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: the commit asks the adapter to reset the stale branch to base.
    expect(gh.commits[0]!.resetToBase).toBe(true);
  });

  it('CR-1: a stale manifest on the base branch is deleted in the same commit; the new manifest is kept', async () => {
    gh.basePaths = [
      '.devdigest/agent-a/agents/old.yaml',
      '.devdigest/agent-a/agents/agent-a.yaml',
      '.devdigest/other/keep.txt',
    ];
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: only the other manifest is deleted; the exported one is rewritten, not deleted.
    expect(gh.commits).toHaveLength(1);
    expect(gh.commits[0]!.deletePaths).toEqual(['.devdigest/agent-a/agents/old.yaml']);
    expect(gh.commits[0]!.files.map((f) => f.path)).toContain('.devdigest/agent-a/agents/agent-a.yaml');
  });

  it('CR-10a: with an open PR, a stale manifest that exists only on the PR branch is deleted', async () => {
    gh.openPrs.set('devdigest/ci-agent-a', { url: 'https://github.com/acme/payments-api/pull/77' });
    gh.basePaths = [];
    gh.branchPaths = ['.devdigest/agent-a/agents/old.yaml'];
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: the branch-only manifest is removed in the commit built on the branch head.
    expect(res.statusCode).toBe(200);
    expect(gh.commits[0]!.deletePaths).toEqual(['.devdigest/agent-a/agents/old.yaml']);
  });

  it('CR-10b: with an open PR, a base manifest already deleted on the branch is not deleted again', async () => {
    gh.openPrs.set('devdigest/ci-agent-a', { url: 'https://github.com/acme/payments-api/pull/77' });
    gh.basePaths = ['.devdigest/agent-a/agents/old.yaml'];
    gh.branchPaths = [];
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: export succeeds and sends no delete for the path already gone on the branch.
    expect(res.statusCode).toBe(200);
    expect(gh.commits[0]!.deletePaths ?? []).toEqual([]);
  });

  it('CR-6: a zip export keeps the PR url of an existing installation', async () => {
    const out = (await post(`/agents/${agentA}/export-ci`, body(repoMain))).json() as CiExport;
    const res = await app.inject({ method: 'POST', url: `/agents/${agentA}/export-ci/zip`, payload: body(repoMain) });
    expect(res.statusCode).toBe(200);
    const rows = await db().select().from(t.ciInstallations);
    // Expected: the open-PR link survives the zip export.
    expect(rows[0]!.prUrl).toBe(out.pr_url);
  });

  it('AC-39: nothing is ever committed to the default branch', async () => {
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: every commit targets a devdigest/ci-* branch, never the base.
    expect(gh.commits.length).toBeGreaterThan(0);
    expect(gh.commits.every((c) => c.branch.startsWith('devdigest/ci-') && c.branch !== c.base)).toBe(true);
  });

  it('AC-40: a rename and re-export keeps the first slug, paths and branch', async () => {
    const first = (await post(`/agents/${agentA}/export-ci`, body(repoMain))).json() as CiExport;
    await db().update(t.agents).set({ name: 'Totally Renamed' }).where(eq(t.agents.id, agentA));
    const second = (await post(`/agents/${agentA}/export-ci`, body(repoMain))).json() as CiExport;
    await db().update(t.agents).set({ name: 'Agent A' }).where(eq(t.agents.id, agentA));
    // Expected: the manifest stays at the first path and the branch does not change.
    expect(first.files[0]!.path).toBe('.devdigest/agent-a/agents/agent-a.yaml');
    expect(second.files.map((f) => f.path)).toEqual(first.files.map((f) => f.path));
    expect(second.installation.slug).toBe('agent-a');
    expect(gh.commits.map((c) => c.branch)).toEqual(['devdigest/ci-agent-a', 'devdigest/ci-agent-a']);
  });

  it("AC-84: only the agent's own unlinked skill is deleted; another agent's files on base stay", async () => {
    gh.basePaths = [
      '.devdigest/agent-a/skills/old-skill.md',
      '.devdigest/agent-b/agents/agent-b.yaml',
      '.devdigest/agent-b/skills/b-skill.md',
      '.github/workflows/devdigest-agent-b.yml',
    ];
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    // Expected: the single stale path of A's own folder is deleted, nothing of B.
    expect(gh.commits[0]!.deletePaths).toEqual(['.devdigest/agent-a/skills/old-skill.md']);
  });

  it("AC-85: an export writes nothing under another agent's folder, workflow or branch", async () => {
    await post(`/agents/${agentB}/export-ci`, body(repoMain));
    gh.commits = [];
    gh.calls = [];
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    const paths = gh.commits[0]!.files.map((f) => f.path);
    // Expected: none of B's paths, and not B's branch.
    expect(paths.some((p) => p.startsWith('.devdigest/agent-b/'))).toBe(false);
    expect(paths).not.toContain('.github/workflows/devdigest-agent-b.yml');
    expect(gh.commits.every((c) => c.branch !== 'devdigest/ci-agent-b')).toBe(true);
    expect(gh.commits[0]!.deletePaths ?? []).toEqual([]);
  });

  it('AC-88: slugs are made unique per repository and never "runner"', async () => {
    const bot = await makeAgent('Bot');
    const bang = await makeAgent('Bot!');
    const runnerAgent = await makeAgent('Runner');
    try {
      const slugs: string[] = [];
      for (const id of [bot, bang, runnerAgent]) {
        slugs.push(((await post(`/agents/${id}/export-ci`, body(repoMain))).json() as CiExport).installation.slug);
      }
      // Expected: bot, bot-2, runner-2.
      expect(slugs).toEqual(['bot', 'bot-2', 'runner-2']);
      // Expected: the second one writes only under its own folder, on its own branch.
      const second = gh.commits[1]!;
      expect(second.branch).toBe('devdigest/ci-bot-2');
      for (const f of second.files) {
        expect(
          f.path.startsWith('.devdigest/bot-2/') ||
            f.path === '.devdigest/runner/index.js' ||
            f.path === '.github/workflows/devdigest-bot-2.yml',
        ).toBe(true);
      }
    } finally {
      for (const id of [bot, bang, runnerAgent]) await db().delete(t.agents).where(eq(t.agents.id, id));
    }
  });

  it('AC-41: two exports leave one installation holding the second values', async () => {
    await post(`/agents/${agentA}/export-ci`, body(repoMain, { post_as: 'none', triggers: ['opened'] }));
    await post(`/agents/${agentA}/export-ci`, body(repoMain, { post_as: 'github_review', triggers: ['opened', 'reopened'] }));
    const rows = await db().select().from(t.ciInstallations);
    // Expected: one row with the second export's values.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ postAs: 'github_review', triggers: ['opened', 'reopened'] });
    // Expected: the skill snapshot lists the two exported skills with their versions.
    expect(rows[0]!.exportedSkills).toHaveLength(2);
  });

  it('AC-42/49: the zip holds the preview files, and records an installation without a PR url', async () => {
    const preview = (await post(`/agents/${agentA}/ci/preview`, body(repoMain))).json() as CiPreview;
    const res = await app.inject({ method: 'POST', url: `/agents/${agentA}/export-ci/zip`, payload: body(repoMain) });
    // Expected: a zip download with the fixed file name.
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toBe('attachment; filename="devdigest-ci.zip"');
    const entries = unzipSync(new Uint8Array(res.rawPayload));
    // Expected: same paths and same contents as the preview.
    expect(Object.keys(entries).sort()).toEqual(preview.files.map((f) => f.path).sort());
    for (const f of preview.files) expect(strFromU8(entries[f.path]!)).toBe(f.contents);
    // Expected: installation recorded with no PR, and no GitHub call.
    const rows = await db().select().from(t.ciInstallations);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.prUrl).toBeNull();
    expect(gh.calls).toEqual([]);
  });

  it('action "files" on export-ci is a 422 (zip has its own route)', async () => {
    const res = await post(`/agents/${agentA}/export-ci`, body(repoMain, { action: 'files' }));
    // Expected: validation error, no GitHub call.
    expect(res.statusCode).toBe(422);
    expect(gh.calls).toEqual([]);
  });

  it('AC-48: two concurrent exports to one repository give one 200, one 409 and one commit', async () => {
    const release = gh.holdCommit();
    const first = post(`/agents/${agentA}/export-ci`, body(repoTwo));
    // Wait until the first export is inside the (held) commit.
    await vi.waitFor(() => expect(gh.calls).toContain('commitFiles'));
    const second = await post(`/agents/${agentA}/export-ci`, body(repoTwo));
    release();
    const firstRes = await first;
    // Expected: one winner, one 409 with the stable code.
    expect(firstRes.statusCode).toBe(200);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('ci_export_in_progress');
    // Expected: exactly one commit.
    expect(gh.commits).toHaveLength(1);
  });

  it('AC-60: saving the fail-on gate does not call GitHub', async () => {
    const res = await app.inject({ method: 'PUT', url: `/agents/${agentA}`, payload: { ci_fail_on: 'any' } });
    // Expected: saved, with zero GitHub calls.
    expect(res.statusCode).toBe(200);
    expect(gh.calls).toEqual([]);
    await db().update(t.agents).set({ ciFailOn: 'warning' }).where(eq(t.agents.id, agentA));
  });

  it('NFR-6: a GitHub failure at any call never moves a ref before the commit and never opens a second PR', async () => {
    const methods = ['getDefaultBranch', 'findOpenPr', 'commitFiles', 'openPullRequest'] as const;
    for (const method of methods) {
      gh.commits = [];
      gh.prs = [];
      gh.openPrs.clear();
      gh.failOn(method, new GitHubError('boom', { status: 500, message: 'boom' }));
      const res = await post(`/agents/${agentA}/export-ci`, body(repoMain));
      // Expected: a clean 502 error, no installation recorded.
      expect(res.statusCode).toBe(502);
      expect(await db().select().from(t.ciInstallations)).toHaveLength(0);
      // Expected: a failure before the commit leaves GitHub untouched.
      if (method !== 'openPullRequest') expect(gh.commits).toHaveLength(0);
      gh.clearFailures();
      // Retry: still exactly one PR in total.
      const retry = await post(`/agents/${agentA}/export-ci`, body(repoMain));
      expect(retry.statusCode).toBe(200);
      expect(gh.prs).toHaveLength(1);
      await db().delete(t.ciInstallations);
    }
  });

  it('NFR-1: the token and API key never appear in responses, logs or last_error', async () => {
    const outputs: string[] = [];
    outputs.push((await post(`/agents/${agentA}/ci/preview`, body(repoMain))).body);
    outputs.push((await post(`/agents/${agentA}/export-ci`, body(repoMain))).body);
    outputs.push((await post(`/agents/${agentA}/export-ci/zip`, body(repoTwo))).body);
    gh.failOn('commitFiles', new GitHubError('GitHub said no', { status: 500, message: 'no' }));
    outputs.push((await post(`/agents/${agentA}/export-ci`, body(repoMain))).body);
    outputs.push(JSON.stringify(await db().select().from(t.ciInstallations)));
    outputs.push(...logCalls);
    // Expected: no secret value anywhere.
    for (const out of outputs) {
      expect(out).not.toContain(SECRET);
      expect(out).not.toContain('sk-or-SECRET');
    }
  });

  it('NFR-4: no LLM call is made by preview, export or zip', async () => {
    await post(`/agents/${agentA}/ci/preview`, body(repoMain));
    await post(`/agents/${agentA}/export-ci`, body(repoMain));
    await post(`/agents/${agentA}/export-ci/zip`, body(repoMain));
    // Expected: the mock LLM was never touched.
    expect(llm.calls).toEqual([]);
  });
});
