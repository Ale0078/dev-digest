import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OctokitGitHubClient, mapGitHubError } from '../src/adapters/github/octokit.js';
import { FsRunnerBundle } from '../src/adapters/runner-bundle/fs.js';
import { MockGitHubClient, MockRunnerBundle } from '../src/adapters/mocks.js';
import { AppError } from '../src/platform/errors.js';

// Covers: SPEC-04 AC-20 (FsRunnerBundle), AC-35/AC-38 (commitFiles resetToBase),
// AC-44/45/46 (error mapping), AC-65 (artifact 404/410 -> null), AC-72, AC-74, NFR-1.

const REPO = { owner: 'acme', name: 'api' };
const TOKEN = 'ghp_SECRET_TOKEN_VALUE';

interface Call {
  method: string;
  url: string;
  body: unknown;
}

type Handler = (call: Call) => { status?: number; json?: unknown; bytes?: Uint8Array; headers?: Record<string, string> };

function makeClient(handler: Handler) {
  const calls: Call[] = [];
  const fakeFetch = (async (input: unknown, init?: { method?: string; body?: unknown }) => {
    const url = typeof input === 'string' ? input : (input as { url: string }).url;
    const call: Call = {
      method: init?.method ?? 'GET',
      url: decodeURIComponent(new URL(url).pathname) + new URL(url).search,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const r = handler(call);
    const headers = { 'content-type': r.bytes ? 'application/zip' : 'application/json', ...r.headers };
    return new Response(r.bytes ?? JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers });
  }) as unknown as typeof fetch;
  return { client: new OctokitGitHubClient(TOKEN, fakeFetch), calls };
}

async function thrown(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('expected a rejection');
}

describe('OctokitGitHubClient (injected fetch)', () => {
  it('getDefaultBranch reads default_branch from GitHub', async () => {
    // arrange
    const { client } = makeClient(() => ({ json: { default_branch: 'develop' } }));
    // Expected: the branch GitHub reports, not an assumed "main".
    expect(await client.getDefaultBranch(REPO)).toBe('develop');
  });

  it('listWorkflowRuns maps the run fields and the PR number', async () => {
    // arrange
    const { client, calls } = makeClient(() => ({
      json: {
        workflow_runs: [
          {
            id: 7,
            run_attempt: 2,
            status: 'completed',
            conclusion: 'success',
            html_url: 'https://github.com/acme/api/actions/runs/7',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:05:00Z',
            run_started_at: '2026-01-01T00:01:00Z',
            pull_requests: [{ number: 5 }],
          },
        ],
      },
    }));
    // act
    const runs = await client.listWorkflowRuns(REPO, 'devdigest-agent-a.yml', { perPage: 100 });
    // Expected: one run with attempt 2, PR 5, and the request used per_page=100 on the workflow file.
    expect(runs).toEqual([
      {
        id: 7,
        run_attempt: 2,
        status: 'completed',
        conclusion: 'success',
        html_url: 'https://github.com/acme/api/actions/runs/7',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:05:00Z',
        run_started_at: '2026-01-01T00:01:00Z',
        pr_number: 5,
      },
    ]);
    expect(calls[0]!.url).toContain('/actions/workflows/devdigest-agent-a.yml/runs');
    expect(calls[0]!.url).toContain('per_page=100');
  });

  it('rejects a malformed Actions response with github_error', async () => {
    // arrange
    const { client } = makeClient(() => ({ json: { workflow_runs: [{ id: 'not-a-number' }] } }));
    // act
    const err = await thrown(client.listWorkflowRuns(REPO, 'w.yml', { perPage: 10 }));
    // Expected: untrusted response shapes are refused, not passed on.
    expect(err.code).toBe('github_error');
  });

  it('403 on the runs endpoint -> github_actions_forbidden (AC-74)', async () => {
    // arrange
    const { client } = makeClient(() => ({
      status: 403,
      json: { message: 'Resource not accessible by personal access token' },
    }));
    // act
    const err = await thrown(client.listWorkflowRuns(REPO, 'w.yml', { perPage: 10 }));
    // Expected: the per-installation Actions: read hint, HTTP 403.
    expect(err.code).toBe('github_actions_forbidden');
    expect(err.statusCode).toBe(403);
  });

  it('403 with x-ratelimit-remaining 0 -> github_unavailable (AC-72)', async () => {
    // arrange
    const { client } = makeClient(() => ({
      status: 403,
      json: { message: 'API rate limit exceeded' },
      headers: { 'x-ratelimit-remaining': '0' },
    }));
    // act
    const err = await thrown(client.listWorkflowRuns(REPO, 'w.yml', { perPage: 10 }));
    // Expected: a rate-limit 403 is "unavailable", not "forbidden".
    expect(err.code).toBe('github_unavailable');
    expect(err.statusCode).toBe(502);
  });

  it('listRunArtifacts returns id, name, expired and size', async () => {
    // arrange
    const { client } = makeClient(() => ({
      json: { total_count: 1, artifacts: [{ id: 9, name: 'devdigest-result', expired: false, size_in_bytes: 321, extra: 1 }] },
    }));
    // Expected: only the four known fields are returned.
    expect(await client.listRunArtifacts(REPO, 7)).toEqual([
      { id: 9, name: 'devdigest-result', expired: false, size_in_bytes: 321 },
    ]);
  });

  it('downloadArtifact returns the bytes, and null on 404 and 410 (AC-65)', async () => {
    // arrange
    const bytes = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);
    const ok = makeClient(() => ({ bytes }));
    // Expected: the zip bytes round-trip.
    expect(Array.from((await ok.client.downloadArtifact(REPO, 9))!)).toEqual(Array.from(bytes));
    for (const status of [404, 410]) {
      // arrange
      const gone = makeClient(() => ({ status, json: { message: 'gone' } }));
      // Expected: an expired or missing artifact is null, not an error.
      expect(await gone.client.downloadArtifact(REPO, 9)).toBeNull();
    }
  });

  it('commitFiles with resetToBase builds on the base head and force-moves the branch (AC-38)', async () => {
    // arrange
    const { client, calls } = makeClient((c) => {
      if (c.url.endsWith('/git/ref/heads/devdigest/ci-agent-a')) return { json: { object: { sha: 'STALE' } } };
      if (c.url.endsWith('/git/ref/heads/main')) return { json: { object: { sha: 'BASE' } } };
      if (c.url.includes('/git/commits/BASE')) return { json: { tree: { sha: 'BASETREE' } } };
      if (c.url.endsWith('/git/trees')) return { json: { sha: 'NEWTREE' } };
      if (c.url.endsWith('/git/commits')) return { json: { sha: 'NEWCOMMIT' } };
      return { json: {} };
    });
    // act
    await client.commitFiles(REPO, {
      branch: 'devdigest/ci-agent-a',
      base: 'main',
      message: 'm',
      files: [{ path: 'a.txt', contents: 'x' }],
      resetToBase: true,
    });
    // Expected: the commit's parent is the base head, never the stale branch head.
    const commit = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    expect((commit.body as { parents: string[] }).parents).toEqual(['BASE']);
    // Expected: the existing branch is force-updated, not re-created.
    const upd = calls.find((c) => c.method === 'PATCH')!;
    expect(upd.url).toContain('/git/refs/heads/devdigest/ci-agent-a');
    expect((upd.body as { force: boolean }).force).toBe(true);
  });

  it('commitFiles puts deletePaths into the tree as entries with sha null', async () => {
    // arrange
    const { client, calls } = makeClient((c) => {
      if (c.url.endsWith('/git/ref/heads/devdigest/ci-agent-a')) return { json: { object: { sha: 'HEAD1' } } };
      if (c.url.includes('/git/commits/HEAD1')) return { json: { tree: { sha: 'T' } } };
      if (c.url.endsWith('/git/trees')) return { json: { sha: 'NEWTREE' } };
      if (c.url.endsWith('/git/commits')) return { json: { sha: 'NEWCOMMIT' } };
      return { json: {} };
    });
    // act
    await client.commitFiles(REPO, {
      branch: 'devdigest/ci-agent-a',
      base: 'main',
      message: 'm',
      files: [{ path: 'a.txt', contents: 'x' }],
      deletePaths: ['old.yaml'],
    });
    const tree = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'))!;
    // Expected: the new file carries content and the deleted one a null sha.
    const entries = (tree.body as { tree: { path: string; sha?: string | null; content?: string }[] }).tree;
    expect(entries.find((e) => e.path === 'a.txt')).toMatchObject({ content: 'x' });
    expect(entries.find((e) => e.path === 'old.yaml')).toMatchObject({ sha: null });
  });

  it('listPaths returns file paths of a directory, and [] when it is missing', async () => {
    // arrange
    const ok = makeClient(() => ({
      json: [
        { type: 'file', path: '.devdigest/agent-a/agents/a.yaml' },
        { type: 'dir', path: '.devdigest/agent-a/agents/sub' },
      ],
    }));
    // Expected: only files are listed.
    expect(await ok.client.listPaths(REPO, 'main', '.devdigest/agent-a/agents')).toEqual(['.devdigest/agent-a/agents/a.yaml']);
    const missing = makeClient(() => ({ status: 404, json: { message: 'Not Found' } }));
    // Expected: a missing directory is empty, not an error.
    expect(await missing.client.listPaths(REPO, 'main', '.devdigest/agent-a/agents')).toEqual([]);
  });

  it('commitFiles without resetToBase fast-forwards from the existing branch head', async () => {
    // arrange
    const { client, calls } = makeClient((c) => {
      if (c.url.endsWith('/git/ref/heads/devdigest/ci-agent-a')) return { json: { object: { sha: 'HEAD1' } } };
      if (c.url.includes('/git/commits/HEAD1')) return { json: { tree: { sha: 'T' } } };
      if (c.url.endsWith('/git/trees')) return { json: { sha: 'NEWTREE' } };
      if (c.url.endsWith('/git/commits')) return { json: { sha: 'NEWCOMMIT' } };
      return { json: {} };
    });
    // act
    await client.commitFiles(REPO, { branch: 'devdigest/ci-agent-a', base: 'main', message: 'm', files: [] });
    // Expected: the parent is the existing branch head.
    const commit = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    expect((commit.body as { parents: string[] }).parents).toEqual(['HEAD1']);
  });

  it('a workflow-scope refusal -> github_workflow_scope on 404 and 422 (AC-44)', async () => {
    for (const status of [404, 422]) {
      // arrange
      const { client } = makeClient((c) => {
        if (c.url.includes('/git/ref/heads/')) return { json: { object: { sha: 'S' } } };
        if (c.url.includes('/git/commits/')) return { json: { tree: { sha: 'T' } } };
        return {
          status,
          json: {
            message:
              'refusing to allow a Personal Access Token to create or update workflow `.github/workflows/x.yml` without `workflow` scope',
          },
        };
      });
      // act
      const err = await thrown(
        client.commitFiles(REPO, { branch: 'b', base: 'main', message: 'm', files: [{ path: 'a', contents: 'x' }] }),
      );
      // Expected: the dedicated scope error, not a generic github_error.
      expect(err.code).toBe('github_workflow_scope');
    }
  });

  it('never leaks the token into a mapped error (NFR-1)', async () => {
    // arrange
    const { client } = makeClient(() => ({ status: 422, json: { message: 'Validation Failed' } }));
    // act
    const err = await thrown(client.openPullRequest(REPO, { title: 't', head: 'h', base: 'main', body: 'b' }));
    // Expected: a generic github_error with status 422 and GitHub's own message.
    expect(err.code).toBe('github_error');
    expect(err.details).toEqual({ status: 422, message: 'Validation Failed' });
    // Expected: no part of the error carries the token.
    expect(JSON.stringify({ m: err.message, d: err.details, s: err.stack })).not.toContain(TOKEN);
  });
});

describe('mapGitHubError', () => {
  it('maps 429 and 5xx to github_unavailable (AC-72)', () => {
    // Expected: transient statuses are "unavailable" (HTTP 502).
    expect(mapGitHubError({ status: 429 }).code).toBe('github_unavailable');
    expect(mapGitHubError({ status: 503 }).code).toBe('github_unavailable');
  });

  it('maps a plain 403 outside Actions to github_error, 401 to github_error (AC-46)', () => {
    // Expected: only Actions calls get the Actions: read hint.
    expect(mapGitHubError({ status: 403, response: { data: { message: 'nope' } } }).code).toBe('github_error');
    expect(mapGitHubError({ status: 401 }).code).toBe('github_error');
  });

  it('passes an AppError through unchanged', () => {
    // arrange
    const original = new AppError('x', 'y');
    // Expected: already-translated errors are not re-wrapped.
    expect(mapGitHubError(original)).toBe(original);
  });
});

describe('runner bundle', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
  });

  it('FsRunnerBundle reads the file and returns null when it is missing (AC-20)', async () => {
    // arrange
    const dir = await mkdtemp(path.join(tmpdir(), 'runner-'));
    dirs.push(dir);
    await writeFile(path.join(dir, 'index.js'), 'console.log(1);');
    // Expected: the built script text.
    expect(await new FsRunnerBundle(path.join(dir, 'index.js')).read()).toBe('console.log(1);');
    // Expected: a missing build is null so the service can report ci_runner_unavailable.
    expect(await new FsRunnerBundle(path.join(dir, 'missing.js')).read()).toBeNull();
  });

  it('MockRunnerBundle returns its text, or null when constructed with null', async () => {
    // Expected: a default stub text and an explicit "not built" mode.
    expect(await new MockRunnerBundle().read()).toContain('mock');
    expect(await new MockRunnerBundle(null).read()).toBeNull();
  });
});

describe('MockGitHubClient CI stubs', () => {
  it('returns main, no runs, no artifacts, no download', async () => {
    // arrange
    const gh = new MockGitHubClient();
    // Expected: harmless defaults so existing consumers keep working.
    expect(await gh.getDefaultBranch(REPO)).toBe('main');
    expect(await gh.listWorkflowRuns(REPO, 'w.yml', { perPage: 1 })).toEqual([]);
    expect(await gh.listRunArtifacts(REPO, 1)).toEqual([]);
    expect(await gh.downloadArtifact(REPO, 1)).toBeNull();
  });
});
