import type {
  CiExport,
  CiExportInput,
  CiFile,
  CiPreview,
  CiPreviewInput,
  GitHubClient,
  RepoRef,
} from '@devdigest/shared';
import {
  CiExportInProgressError,
  CiProviderUnsupportedError,
  CiRepoTakenError,
  CiRunnerUnavailableError,
  ConfigError,
  GitHubTokenMissingError,
  NotFoundError,
  ValidationError,
} from '../../platform/errors.js';
import { buildBundle, manifestPathFor } from './bundle.js';
import { CI_BRANCH, COMMIT_MESSAGE, MANIFEST_DIR, MSG, PR_TITLE } from './constants.js';
import type { RunnerBundle } from './ports.js';
import type { CiAgent, CiAgentsPort, CiRepo, CiSkill, CiStore, ExportedSkill } from './types.js';
import { zipFiles } from './zip.js';

export interface CiExportDeps {
  store: CiStore;
  agents: CiAgentsPort;
  github: () => Promise<GitHubClient>;
  runnerBundle: RunnerBundle;
  now: () => Date;
}

/** Everything the shared guards resolved before a bundle is built. */
interface Prepared {
  agent: CiAgent;
  repo: CiRepo;
  skills: CiSkill[];
  manifestPath: string;
  /** The open-PR link of an existing installation, kept by a zip export. */
  existingPrUrl: string | null;
  runner: string;
}

function repoRef(fullName: string): RepoRef {
  const i = fullName.indexOf('/');
  return { owner: fullName.slice(0, i), name: fullName.slice(i + 1) };
}

const PR_BODY = [
  'Adds the DevDigest reviewer agent to this repository as a GitHub Actions workflow.',
  '',
  'Before merging:',
  '- Add the repository secret `OPENROUTER_API_KEY` (Settings > Secrets and variables > Actions).',
  '- Allow Actions to create and approve pull requests if you post results as a GitHub review.',
  '- Merge this PR so the workflow runs on new pull requests.',
].join('\n');

/** Use cases of the Export-to-CI wizard: preview, open a PR, download a zip (SPEC-04). */
export class CiExportService {
  /** Repositories with an export in flight (per repository, in-process). */
  private readonly locks = new Set<string>();

  constructor(private readonly deps: CiExportDeps) {}

  /** Build the bundle without writing anything (the wizard's Preview step). */
  async preview(workspaceId: string, agentId: string, input: CiPreviewInput): Promise<CiPreview> {
    const p = await this.prepare(workspaceId, agentId, input.repo);
    return { files: this.files(p, input.triggers, input.post_as) };
  }

  /** Commit the bundle to `devdigest/ci`, open the PR when none is open, record the installation. */
  async export(workspaceId: string, agentId: string, input: CiExportInput): Promise<CiExport> {
    if (input.action !== 'open_pr') throw new ValidationError(MSG.filesViaZip);
    const p = await this.prepare(workspaceId, agentId, input.repo);
    const files = this.files(p, input.triggers, input.post_as, input.workflow);

    if (this.locks.has(p.repo.id)) throw new CiExportInProgressError();
    this.locks.add(p.repo.id);
    try {
      const github = await this.githubClient();
      const ref = repoRef(p.repo.fullName);
      const base = await github.getDefaultBranch(ref);
      const open = await github.findOpenPr(ref, CI_BRANCH);
      // A manifest left by a deleted agent would leave two in the directory and break the runner.
      const keep = new Set(files.map((f) => f.path));
      // List on the tree the commit is built from: the PR branch head when it is kept, else base.
      const parent = open === null ? base : CI_BRANCH;
      const stale = (await github.listPaths(ref, parent, MANIFEST_DIR)).filter((path) => !keep.has(path));
      await github.commitFiles(ref, {
        branch: CI_BRANCH,
        base,
        resetToBase: open === null,
        message: COMMIT_MESSAGE,
        files: files.map((f) => ({ path: f.path, contents: f.contents })),
        deletePaths: stale,
      });
      const prUrl =
        open?.url ??
        (await github.openPullRequest(ref, { title: PR_TITLE, head: CI_BRANCH, base, body: PR_BODY })).url;
      const installation = await this.deps.store.upsertInstallation({
        agentId: p.agent.id,
        repoId: p.repo.id,
        repo: p.repo.fullName,
        prUrl,
        ciFailOn: p.agent.ciFailOn,
        triggers: input.triggers,
        postAs: input.post_as,
        manifestPath: p.manifestPath,
        exportedSkills: this.snapshot(p.skills),
        installedAt: this.deps.now(),
      });
      return { installation, files, pr_url: prUrl };
    } finally {
      this.locks.delete(p.repo.id);
    }
  }

  /** The same bundle as a zip; records the installation without a PR (AC-42). No GitHub call. */
  async exportZip(workspaceId: string, agentId: string, input: CiExportInput): Promise<Uint8Array> {
    const p = await this.prepare(workspaceId, agentId, input.repo);
    const files = this.files(p, input.triggers, input.post_as, input.workflow);
    const zip = zipFiles(files, this.deps.now());
    await this.deps.store.upsertInstallation({
      agentId: p.agent.id,
      repoId: p.repo.id,
      repo: p.repo.fullName,
      prUrl: p.existingPrUrl,
      ciFailOn: p.agent.ciFailOn,
      triggers: input.triggers,
      postAs: input.post_as,
      manifestPath: p.manifestPath,
      exportedSkills: this.snapshot(p.skills),
      installedAt: this.deps.now(),
    });
    return zip;
  }

  /** Guards shared by preview, export and zip. All of them run before any GitHub call. */
  private async prepare(workspaceId: string, agentId: string, repoName: string): Promise<Prepared> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const repo = await this.deps.store.findRepo(workspaceId, repoName);
    if (!repo) throw new NotFoundError('Repository not found');
    if (agent.provider !== 'openrouter') throw new CiProviderUnsupportedError();
    const existing = await this.deps.store.findInstallationByRepo(repo.id);
    if (existing && existing.agentId !== agent.id) throw new CiRepoTakenError();
    const runner = await this.deps.runnerBundle.read();
    if (runner === null) throw new CiRunnerUnavailableError();
    const skills = await this.deps.agents.effectiveSkills(agent.id);
    return {
      agent,
      repo,
      skills,
      runner,
      manifestPath: existing?.manifestPath || manifestPathFor(agent.name),
      existingPrUrl: existing?.prUrl ?? null,
    };
  }

  private files(
    p: Prepared,
    triggers: CiExport['installation']['triggers'],
    postAs: CiExport['installation']['post_as'],
    workflow?: string,
  ): CiFile[] {
    return buildBundle({
      agent: p.agent,
      skills: p.skills,
      manifestPath: p.manifestPath,
      runner: p.runner,
      triggers,
      postAs,
      workflow,
    });
  }

  private snapshot(skills: CiSkill[]): ExportedSkill[] {
    return skills.map((s) => ({ skill_id: s.id, version: s.version }));
  }

  private async githubClient(): Promise<GitHubClient> {
    try {
      return await this.deps.github();
    } catch (err) {
      if (err instanceof ConfigError) throw new GitHubTokenMissingError();
      throw err;
    }
  }
}
