import { Octokit } from 'octokit';
import { z } from 'zod';
import type {
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  PrStatus,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  PullTouchingFiles,
  WorkflowRunMeta,
  RunArtifactMeta,
} from '@devdigest/shared';
import { withRetry, withTimeout } from '../../platform/resilience.js';
import {
  AppError,
  GitHubActionsForbiddenError,
  GitHubError,
  GitHubUnavailableError,
  GitHubWorkflowScopeError,
} from '../../platform/errors.js';

const TIMEOUT = 30_000;

function mapStatus(state: string, merged: boolean | undefined): PrStatus {
  if (merged) return 'merged';
  if (state === 'closed') return 'closed';
  return 'open';
}

const DefaultBranchResponse = z.object({ default_branch: z.string().min(1) });
const WorkflowRunsResponse = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number(),
      run_attempt: z.number().nullish(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
      html_url: z.string(),
      created_at: z.string(),
      updated_at: z.string(),
      run_started_at: z.string().nullish(),
      pull_requests: z.array(z.object({ number: z.number() })).nullish(),
    }),
  ),
});
const ArtifactsResponse = z.object({
  artifacts: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      expired: z.boolean(),
      size_in_bytes: z.number(),
    }),
  ),
});

const MAX_MESSAGE = 300;

interface GitHubErrorShape {
  status?: number;
  message?: string;
  response?: { headers?: Record<string, string | undefined>; data?: { message?: unknown } };
}

/**
 * Translate an Octokit/GitHub failure into an AppError. The message is built
 * from the status and GitHub's own `message` only — never from the raw error,
 * which can carry request headers (and so the token).
 * `actions` marks calls to the Actions endpoints (a 403 there means "Actions: read" is missing).
 */
export function mapGitHubError(err: unknown, opts: { actions?: boolean } = {}): AppError {
  if (err instanceof AppError) return err;
  const e = (err ?? {}) as GitHubErrorShape;
  const status = typeof e.status === 'number' ? e.status : null;
  const raw = e.response?.data?.message;
  const message = (typeof raw === 'string' ? raw : 'GitHub request failed').slice(0, MAX_MESSAGE);

  if (/refusing to allow.*workflow/i.test(message) && (status === 403 || status === 404 || status === 422)) {
    return new GitHubWorkflowScopeError();
  }
  const rateLimited = status === 403 && e.response?.headers?.['x-ratelimit-remaining'] === '0';
  const code = (err as { code?: string } | null)?.code;
  const network =
    status === null &&
    ((err as Error | null)?.name === 'TimeoutError' ||
      code === 'ECONNRESET' ||
      code === 'ETIMEDOUT' ||
      code === 'ENOTFOUND');
  if (network || (status !== null && (status === 429 || rateLimited || status >= 500))) {
    return new GitHubUnavailableError(undefined, { status, message });
  }
  if (status === 403 && opts.actions) return new GitHubActionsForbiddenError();
  return new GitHubError(
    status === null ? `GitHub request failed: ${message}` : `GitHub responded ${status}: ${message}`,
    { status, message },
  );
}

function parseResponse<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new GitHubError('GitHub returned an unexpected response shape', {
      status: null,
      message: 'unexpected response shape',
    });
  }
  return parsed.data;
}

/**
 * GitHubClient over Octokit REST — thin. PAT auth (fine-grained).
 * Reads PR list/detail/files/commits/issue; posts reviews; opens PRs.
 */
export class OctokitGitHubClient implements GitHubClient {
  private octokit: Octokit;

  /** `fetchImpl` lets tests inject a fake `fetch` (no network); it also turns off the
   * Octokit throttle plugin, which spaces write requests 1 s apart. */
  constructor(token: string, fetchImpl?: typeof fetch) {
    this.octokit = new Octokit({
      auth: token,
      ...(fetchImpl
        ? { request: { fetch: fetchImpl }, throttle: { enabled: false }, retry: { enabled: false } }
        : {}),
    });
  }

  /** Run a CI-facing call with retry/timeout and translate failures to AppErrors. */
  private async ci<T>(fn: () => Promise<T>, opts: { actions?: boolean } = {}): Promise<T> {
    try {
      return await withRetry(() => withTimeout(fn(), TIMEOUT));
    } catch (err) {
      throw mapGitHubError(err, opts);
    }
  }

  async listPullRequests(repo: RepoRef): Promise<PrMeta[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          // Fetch open + recently merged/closed (most-recently-updated first) so
          // the list shows which PRs are merged vs still open — not just open.
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'all',
            sort: 'updated',
            direction: 'desc',
            per_page: 50,
          });
          return res.data.map((pr) => ({
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: 0,
            deletions: 0,
            files_count: 0, // not present on the list payload; populated by getPullRequest
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
          }));
        })(),
        TIMEOUT,
      ),
    );
  }

  async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const { data: pr } = await this.octokit.rest.pulls.get({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
          });
          const { data: files } = await this.octokit.rest.pulls.listFiles({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const { data: commits } = await this.octokit.rest.pulls.listCommits({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const linkedIssue = await this.resolveLinkedIssue(repo, pr.body ?? '');
          return {
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: pr.additions,
            deletions: pr.deletions,
            files_count: pr.changed_files,
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
            body: pr.body,
            files: files.map((f) => ({
              path: f.filename,
              additions: f.additions,
              deletions: f.deletions,
              patch: f.patch,
            })),
            commits: commits.map((c) => ({
              sha: c.sha,
              message: c.commit.message,
              author: c.commit.author?.name ?? c.author?.login ?? 'unknown',
              committed_at: c.commit.author?.date,
            })),
            linked_issue: linkedIssue,
          };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** linked issue via regex on PR body (#123 / closes #123). */
  private async resolveLinkedIssue(repo: RepoRef, body: string): Promise<IssueMeta | undefined> {
    const m = body.match(/(?:closes|fixes|resolves)?\s*#(\d+)/i);
    if (!m?.[1]) return undefined;
    try {
      return await this.getIssue(repo, Number(m[1]));
    } catch {
      return undefined;
    }
  }

  async postReview(
    repo: RepoRef,
    n: number,
    review: GitHubReviewPayload,
  ): Promise<{ id: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.createReview({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            body: review.body,
            event: review.event,
            comments: review.comments?.map((c) => ({
              path: c.path,
              line: c.line,
              body: c.body,
            })),
          });
          return { id: String(res.data.id) };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** Shape an Octokit review-comment payload into our DTO. */
  private mapReviewComment(c: {
    id: number;
    path: string;
    line?: number | null;
    original_line?: number | null;
    side?: string | null;
    body: string;
    user: { login: string } | null;
    created_at: string;
    html_url: string;
    in_reply_to_id?: number;
  }): PrReviewComment {
    return {
      id: c.id,
      path: c.path,
      line: c.line ?? null,
      original_line: c.original_line ?? null,
      side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      body: c.body,
      user: c.user?.login ?? 'unknown',
      created_at: c.created_at,
      html_url: c.html_url,
      in_reply_to_id: c.in_reply_to_id ?? null,
      // GitHub drops `line` when the comment can no longer be placed on the diff.
      is_outdated: c.line == null,
    };
  }

  async listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.listReviewComments({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          return res.data.map((c) => this.mapReviewComment(c));
        })(),
        TIMEOUT,
      ),
    );
  }

  async createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          if (input.inReplyTo != null) {
            const res = await this.octokit.rest.pulls.createReplyForReviewComment({
              owner: repo.owner,
              repo: repo.name,
              pull_number: n,
              comment_id: input.inReplyTo,
              body: input.body,
            });
            return this.mapReviewComment(res.data);
          }
          const res = await this.octokit.rest.pulls.createReviewComment({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            commit_id: input.commitId,
            path: input.path,
            line: input.line,
            side: input.side ?? 'RIGHT',
            body: input.body,
          });
          return this.mapReviewComment(res.data);
        })(),
        TIMEOUT,
      ),
    );
  }

  async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    return this.ci(async () => {
      const res = await this.octokit.rest.pulls.create({
        owner: repo.owner,
        repo: repo.name,
        title: payload.title,
        head: payload.head,
        base: payload.base,
        body: payload.body,
      });
      return { url: res.data.html_url };
    });
  }

  async commitFiles(
    repo: RepoRef,
    payload: CommitFilesPayload,
  ): Promise<{ branch: string }> {
    return this.ci(async () => {
      const owner = repo.owner;
      const name = repo.name;
      const g = this.octokit.rest.git;

      // Parent commit: the target branch if it already exists (unless
      // `resetToBase`, which discards a stale branch), else the base.
      let parentSha: string;
      let branchExists = false;
      try {
        const ref = await g.getRef({ owner, repo: name, ref: `heads/${payload.branch}` });
        parentSha = ref.data.object.sha;
        branchExists = true;
      } catch (err) {
        if ((err as { status?: number }).status !== 404) throw err;
        const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
        parentSha = baseRef.data.object.sha;
      }
      if (branchExists && payload.resetToBase) {
        const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
        parentSha = baseRef.data.object.sha;
      }

      // New tree layered on the parent's tree (so unrelated files are kept).
      const parentCommit = await g.getCommit({ owner, repo: name, commit_sha: parentSha });
      const tree = await g.createTree({
        owner,
        repo: name,
        base_tree: parentCommit.data.tree.sha,
        tree: [
          ...payload.files.map((f) => ({
            path: f.path,
            mode: '100644' as const,
            type: 'blob' as const,
            content: f.contents,
          })),
          ...(payload.deletePaths ?? []).map((path) => ({
            path,
            mode: '100644' as const,
            type: 'blob' as const,
            sha: null,
          })),
        ],
      });

      const commit = await g.createCommit({
        owner,
        repo: name,
        message: payload.message,
        tree: tree.data.sha,
        parents: [parentSha],
      });

      if (branchExists) {
        await g.updateRef({
          owner,
          repo: name,
          ref: `heads/${payload.branch}`,
          sha: commit.data.sha,
          force: true,
        });
      } else {
        await g.createRef({
          owner,
          repo: name,
          ref: `refs/heads/${payload.branch}`,
          sha: commit.data.sha,
        });
      }
      return { branch: payload.branch };
    });
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    return this.ci(async () => {
      const res = await this.octokit.rest.pulls.list({
        owner: repo.owner,
        repo: repo.name,
        state: 'open',
        head: `${repo.owner}:${branch}`,
        per_page: 1,
      });
      const pr = res.data[0];
      return pr ? { url: pr.html_url } : null;
    });
  }

  async getDefaultBranch(repo: RepoRef): Promise<string> {
    const data = await this.ci(async () => {
      const res = await this.octokit.rest.repos.get({ owner: repo.owner, repo: repo.name });
      return res.data;
    });
    return parseResponse(DefaultBranchResponse, data).default_branch;
  }

  async listPaths(repo: RepoRef, ref: string, dir: string): Promise<string[]> {
    return this.ci(async () => {
      try {
        const res = await this.octokit.rest.repos.getContent({
          owner: repo.owner,
          repo: repo.name,
          path: dir,
          ref,
        });
        if (!Array.isArray(res.data)) return [];
        return res.data.filter((e) => e.type === 'file').map((e) => e.path);
      } catch (err) {
        if ((err as { status?: number }).status === 404) return [];
        throw err;
      }
    });
  }

  async listWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    opts: { perPage: number },
  ): Promise<WorkflowRunMeta[]> {
    const data = await this.ci(
      async () => {
        const res = await this.octokit.rest.actions.listWorkflowRuns({
          owner: repo.owner,
          repo: repo.name,
          workflow_id: workflowFile,
          per_page: opts.perPage,
        });
        return res.data;
      },
      { actions: true },
    );
    return parseResponse(WorkflowRunsResponse, data).workflow_runs.map((r) => ({
      id: r.id,
      run_attempt: r.run_attempt ?? 1,
      status: r.status ?? 'unknown',
      conclusion: r.conclusion,
      html_url: r.html_url,
      created_at: r.created_at,
      updated_at: r.updated_at,
      run_started_at: r.run_started_at ?? null,
      pr_number: r.pull_requests?.[0]?.number ?? null,
    }));
  }

  async listRunArtifacts(repo: RepoRef, runId: number): Promise<RunArtifactMeta[]> {
    const data = await this.ci(
      async () => {
        const res = await this.octokit.rest.actions.listWorkflowRunArtifacts({
          owner: repo.owner,
          repo: repo.name,
          run_id: runId,
          per_page: 100,
        });
        return res.data;
      },
      { actions: true },
    );
    return parseResponse(ArtifactsResponse, data).artifacts;
  }

  async downloadArtifact(repo: RepoRef, artifactId: number): Promise<Uint8Array | null> {
    let data: unknown;
    try {
      data = await this.ci(
        async () => {
          const res = await this.octokit.rest.actions.downloadArtifact({
            owner: repo.owner,
            repo: repo.name,
            artifact_id: artifactId,
            archive_format: 'zip',
          });
          return res.data;
        },
        { actions: true },
      );
    } catch (err) {
      const status = (err as AppError).details as { status?: number | null } | undefined;
      if (err instanceof GitHubError && (status?.status === 404 || status?.status === 410)) return null;
      throw err;
    }
    if (!(data instanceof ArrayBuffer)) {
      throw new GitHubError('GitHub returned an unexpected artifact payload', {
        status: null,
        message: 'unexpected artifact payload',
      });
    }
    return new Uint8Array(data);
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.issues.get({ owner: repo.owner, repo: repo.name, issue_number: n }),
        TIMEOUT,
      ),
    );
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
    };
  }

  async listClosingIssues(
    repo: RepoRef,
    n: number,
  ): Promise<{ owner: string; name: string; number: number }[]> {
    interface ClosingData {
      repository?: {
        pullRequest?: {
          closingIssuesReferences?: {
            nodes?: { number: number; repository: { name: string; owner: { login: string } } }[];
          };
        };
      };
    }
    const data = await withRetry(() =>
      withTimeout(
        this.octokit.graphql<ClosingData>(
          `query($owner: String!, $name: String!, $n: Int!) {
            repository(owner: $owner, name: $name) {
              pullRequest(number: $n) {
                closingIssuesReferences(first: 5) {
                  nodes { number repository { name owner { login } } }
                }
              }
            }
          }`,
          { owner: repo.owner, name: repo.name, n },
        ),
        TIMEOUT,
      ),
    );
    const nodes = data.repository?.pullRequest?.closingIssuesReferences?.nodes ?? [];
    return nodes.map((x) => ({
      owner: x.repository.owner.login,
      name: x.repository.name,
      number: x.number,
    }));
  }

  async listPullsTouchingFiles(
    repo: RepoRef,
    files: string[],
    opts: { commitsPerFile: number },
  ): Promise<PullTouchingFiles[]> {
    if (files.length === 0) return [];
    interface HistoryNode {
      associatedPullRequests?: {
        nodes?: ({ number: number; title: string; mergedAt: string | null; author: { login: string } | null } | null)[];
      };
    }
    interface HistoryData {
      repository?: {
        defaultBranchRef?: { target?: Record<string, { nodes?: HistoryNode[] } | undefined> } | null;
      };
    }
    // Paths are passed ONLY as GraphQL variables ($p0..); aliases f0..fN are
    // built from the index, never from user text.
    const vars = files.map((_, i) => `$p${i}: String!`).join(', ');
    const aliases = files
      .map(
        (_, i) => `f${i}: history(path: $p${i}, first: $n) {
          nodes { associatedPullRequests(first: 3) { nodes { number title mergedAt author { login } } } }
        }`,
      )
      .join('\n');
    const query = `query($owner: String!, $name: String!, $n: Int!, ${vars}) {
      repository(owner: $owner, name: $name) {
        defaultBranchRef { target { ... on Commit { ${aliases} } } }
      }
    }`;
    const variables: Record<string, unknown> = {
      owner: repo.owner,
      name: repo.name,
      n: opts.commitsPerFile,
    };
    files.forEach((f, i) => {
      variables[`p${i}`] = f;
    });
    const data = await withRetry(() =>
      withTimeout(this.octokit.graphql<HistoryData>(query, variables), TIMEOUT),
    );
    const target = data.repository?.defaultBranchRef?.target ?? {};
    const byNumber = new Map<number, PullTouchingFiles>();
    files.forEach((file, i) => {
      for (const commit of target[`f${i}`]?.nodes ?? []) {
        for (const pr of commit.associatedPullRequests?.nodes ?? []) {
          if (!pr) continue;
          const entry = byNumber.get(pr.number) ?? {
            number: pr.number,
            title: pr.title,
            mergedAt: pr.mergedAt,
            author: pr.author?.login ?? 'unknown',
            files: [],
          };
          if (!entry.files.includes(file)) entry.files.push(file);
          byNumber.set(pr.number, entry);
        }
      }
    });
    return [...byNumber.values()];
  }

  async currentLogin(): Promise<string> {
    const res = await withRetry(() =>
      withTimeout(this.octokit.rest.users.getAuthenticated(), TIMEOUT),
    );
    return res.data.login;
  }
}
