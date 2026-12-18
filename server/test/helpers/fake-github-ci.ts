import { zipSync, strToU8 } from 'fflate';
import type {
  CommitFilesPayload,
  OpenPrPayload,
  RepoRef,
  RunArtifactMeta,
  WorkflowRunMeta,
} from '@devdigest/shared';
import { MockGitHubClient } from '../../src/adapters/mocks.js';

export const repoKey = (r: RepoRef) => `${r.owner}/${r.name}`;

type Method =
  | 'getDefaultBranch'
  | 'findOpenPr'
  | 'commitFiles'
  | 'listPaths'
  | 'openPullRequest'
  | 'listWorkflowRuns'
  | 'listRunArtifacts'
  | 'downloadArtifact';

/**
 * GitHub fake for the CI export and Refresh tests (REC7). Records every call, keeps
 * the branch/PR state of the export flow, serves workflow runs and artifacts per
 * repository, and can fail a method or hold `commitFiles` open on demand.
 */
export class FakeGitHubCi extends MockGitHubClient {
  /** Every call in order: `method` or `method:owner/name`. */
  calls: string[] = [];
  defaultBranch = 'main';
  /** Files already on the default branch, by full path. */
  basePaths: string[] = [];
  /** Files on every `devdigest/ci-*` branch head; null = same as the default branch. */
  branchPaths: string[] | null = null;
  /** The open PRs by head branch (`devdigest/ci-<slug>`). */
  openPrs = new Map<string, { url: string }>();
  commits: CommitFilesPayload[] = [];
  prs: OpenPrPayload[] = [];
  runs = new Map<string, WorkflowRunMeta[]>();
  /** Runs per `"owner/name|workflow-file"`; falls back to `runs` for the repository. */
  workflowRuns = new Map<string, WorkflowRunMeta[]>();
  /** The workflow files `listWorkflowRuns` was asked for, in order. */
  listedWorkflows: string[] = [];
  artifacts = new Map<number, RunArtifactMeta[]>();
  downloads = new Map<number, Uint8Array | null>();
  private failures = new Map<string, Error>();
  private gate: Promise<void> | null = null;

  /** Make `method` throw `error` (optionally only for `owner/name`). */
  failOn(method: Method, error: Error, repo?: string): void {
    this.failures.set(repo ? `${method}:${repo}` : method, error);
  }

  clearFailures(): void {
    this.failures.clear();
  }

  /** Hold `commitFiles` until the returned function is called. */
  holdCommit(): () => void {
    let open: () => void = () => undefined;
    this.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    return () => {
      open();
      this.gate = null;
    };
  }

  private enter(method: Method, repo: RepoRef): void {
    this.calls.push(method);
    const err = this.failures.get(`${method}:${repoKey(repo)}`) ?? this.failures.get(method);
    if (err) throw err;
  }

  override async getDefaultBranch(repo: RepoRef): Promise<string> {
    this.enter('getDefaultBranch', repo);
    return this.defaultBranch;
  }

  override async listPaths(repo: RepoRef, ref: string, dir: string): Promise<string[]> {
    this.enter('listPaths', repo);
    const tree = ref === this.defaultBranch ? this.basePaths : (this.branchPaths ?? this.basePaths);
    return tree.filter((p) => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/'));
  }

  override async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    this.enter('findOpenPr', repo);
    return this.openPrs.get(branch) ?? null;
  }

  override async commitFiles(repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }> {
    this.enter('commitFiles', repo);
    if (this.gate) await this.gate;
    // Like GitHub createTree: deleting a path absent from the parent tree is a 422.
    const parent = payload.resetToBase ? this.basePaths : (this.branchPaths ?? this.basePaths);
    for (const path of payload.deletePaths ?? []) {
      if (!parent.includes(path)) throw new Error(`422 delete of missing path ${path}`);
    }
    this.commits.push(payload);
    return { branch: payload.branch };
  }

  override async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    this.enter('openPullRequest', repo);
    this.prs.push(payload);
    const pr = { url: `https://github.com/${repoKey(repo)}/pull/${this.prs.length}` };
    this.openPrs.set(payload.head, pr);
    return pr;
  }

  override async listWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    _opts: { perPage: number },
  ): Promise<WorkflowRunMeta[]> {
    this.enter('listWorkflowRuns', repo);
    this.listedWorkflows.push(workflowFile);
    return this.workflowRuns.get(`${repoKey(repo)}|${workflowFile}`) ?? this.runs.get(repoKey(repo)) ?? [];
  }

  override async listRunArtifacts(repo: RepoRef, runId: number): Promise<RunArtifactMeta[]> {
    this.enter('listRunArtifacts', repo);
    return this.artifacts.get(runId) ?? [];
  }

  override async downloadArtifact(repo: RepoRef, artifactId: number): Promise<Uint8Array | null> {
    this.enter('downloadArtifact', repo);
    return this.downloads.get(artifactId) ?? null;
  }

  /** Register a completed run with a result artifact (zip of `devdigest-result.json`). */
  addCompletedRun(
    repo: string,
    run: Partial<WorkflowRunMeta> & { id: number },
    result: unknown | null,
    workflowFile?: string,
  ): WorkflowRunMeta {
    const meta = this.addRun(repo, { status: 'completed', conclusion: 'success', ...run }, workflowFile);
    if (result !== null) {
      const artifactId = run.id * 10 + (run.run_attempt ?? 1);
      this.artifacts.set(run.id, [
        { id: artifactId, name: 'devdigest-result', expired: false, size_in_bytes: 200 },
      ]);
      this.downloads.set(artifactId, resultZip(result));
    }
    return meta;
  }

  addRun(repo: string, run: Partial<WorkflowRunMeta> & { id: number }, workflowFile?: string): WorkflowRunMeta {
    const meta: WorkflowRunMeta = {
      run_attempt: 1,
      status: 'in_progress',
      conclusion: null,
      html_url: `https://github.com/${repo}/actions/runs/${run.id}`,
      created_at: '2026-06-01T10:00:00Z',
      updated_at: '2026-06-01T10:05:00Z',
      run_started_at: '2026-06-01T10:00:30Z',
      pr_number: 5,
      ...run,
    };
    const map = workflowFile ? this.workflowRuns : this.runs;
    const key = workflowFile ? `${repo}|${workflowFile}` : repo;
    map.set(key, [meta, ...(map.get(key) ?? []).filter((r) => r.id !== meta.id || r.run_attempt !== meta.run_attempt)]);
    return meta;
  }
}

/** The zip the Actions API returns for an artifact holding `devdigest-result.json`. */
export function resultZip(result: unknown): Uint8Array {
  return zipSync({ 'devdigest-result.json': strToU8(JSON.stringify(result)) });
}

/** A valid result artifact body. */
export function result(over: Record<string, unknown> = {}) {
  return {
    findings_count: 3,
    critical: 1,
    warning: 1,
    suggestion: 1,
    cost_usd: 0.02,
    duration_ms: 12_000,
    agent: 'Security Reviewer',
    pr_number: 5,
    ...over,
  };
}
