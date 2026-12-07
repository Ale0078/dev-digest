import type {
  AgentContext,
  ContextFileList,
  ContextFileText,
  SkillContext,
  SpecFile,
} from '@devdigest/shared';
import type { ProjectContextDoc } from '@devdigest/reviewer-core';
import { NotFoundError, RepoNotClonedError } from '../../platform/errors.js';
import {
  LIST_READ_CONCURRENCY,
  MAX_BLOCK_TOKENS,
  MAX_DOC_BYTES,
  MAX_DOC_TOKENS,
  MAX_LIST_FILES,
  TOKEN_CACHE_MAX,
} from './constants.js';
import { applyBudget, compileRoots, docTypeOf, orderRunDocs, truncateToTokens } from './helpers.js';
import type {
  CloneDocs,
  ContextStore,
  EffectiveSkillsSource,
  ReadDocText,
  TokenCounter,
} from './types.js';

export interface ProjectContextDeps {
  store: ContextStore;
  scan: CloneDocs;
  readText: ReadDocText;
  skills: EffectiveSkillsSource;
  tokens: TokenCounter;
  /** Search-root glob patterns, already validated at startup. */
  roots: string[];
  now?: () => Date;
}

export type RunSkipReason = 'missing' | 'not_readable' | 'not_cloned' | 'truncated' | 'over_limit';

export type BriefSkipReason = 'missing' | 'not_readable' | 'not_cloned';

/** What the PR brief reads: the attachments of every enabled agent (see `forBrief`). */
export interface BriefContext {
  /** Documents, in prompt order, text already cut to the per-document cap. */
  docs: ProjectContextDoc[];
  /** Attached documents that could not be used. */
  skipped: { path: string; reason: BriefSkipReason }[];
}

/** What one run injects, and what it did not (see `forRun`). */
export interface RunContext {
  /** Documents to inject, in prompt order, text already cut to the per-document cap. */
  docs: ProjectContextDoc[];
  /** Tokens per injected document (text only), in prompt order. */
  read: { path: string; tokens: number }[];
  /** Attached documents that were not injected, or were cut. */
  skipped: { path: string; reason: RunSkipReason }[];
  /** Number of distinct paths attached to the agent and its effective skills. */
  attachedCount: number;
}

type CachedDoc = { readable: boolean; tokens: number | null };

/**
 * Project Context use cases: list/preview a clone's Markdown documents, manage the
 * attachments of agents and skills, and resolve the documents of one review run.
 * Depends on ports only; throws `NotFoundError` / `RepoNotClonedError`.
 */
export class ProjectContextService {
  private readonly match: (rel: string) => boolean;
  /** Token counts keyed by (clone, path, size, mtime) so a repeated list skips reads and tokenizing. */
  private readonly cache = new Map<string, CachedDoc>();

  constructor(private deps: ProjectContextDeps) {
    this.match = compileRoots(deps.roots);
  }

  // ---- repo documents ----------------------------------------------------------------

  async list(workspaceId: string, repoId: string): Promise<ContextFileList> {
    const clonePath = await this.cloneOf(workspaceId, repoId);
    const scanned = await this.deps.scan(clonePath, this.match);
    const truncated = scanned.length > MAX_LIST_FILES;
    const page = scanned.slice(0, MAX_LIST_FILES);
    const usedBy = await this.deps.store.usedByCounts(workspaceId);

    const files: SpecFile[] = new Array(page.length);
    for (let i = 0; i < page.length; i += LIST_READ_CONCURRENCY) {
      await Promise.all(
        page.slice(i, i + LIST_READ_CONCURRENCY).map(async (doc, j) => {
          const info = await this.inspect(clonePath, doc);
          files[i + j] = {
            path: doc.path,
            size: doc.size,
            updated_at: new Date(doc.mtimeMs).toISOString(),
            type: docTypeOf(doc.path),
            tokens: info.tokens,
            readable: info.readable,
            used_by: usedBy.get(doc.path) ?? 0,
          };
        }),
      );
    }
    return {
      files,
      roots: this.deps.roots,
      truncated,
      scanned_at: (this.deps.now?.() ?? new Date()).toISOString(),
    };
  }

  /** One document's full text. Only paths in the current list are served (404 otherwise). */
  async file(workspaceId: string, repoId: string, path: string): Promise<ContextFileText> {
    const clonePath = await this.cloneOf(workspaceId, repoId);
    const listed = (await this.deps.scan(clonePath, this.match)).some((d) => d.path === path);
    if (!listed) throw new NotFoundError('Document not found');
    const res = await this.deps.readText(clonePath, path, { maxBytes: MAX_DOC_BYTES });
    if (!res.ok) throw new NotFoundError('Document not found');
    return { path, content: res.text, tokens: this.deps.tokens.count(res.text) };
  }

  // ---- attachments -------------------------------------------------------------------

  async getAgent(workspaceId: string, agentId: string): Promise<AgentContext> {
    if (!(await this.deps.store.agentExists(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    const paths = await this.deps.store.getAgentPaths(agentId);
    const skills = await this.deps.skills.effectiveSkills(agentId);
    const bySkill = await this.deps.store.skillPaths(skills.map((s) => s.id));
    const inherited = skills.flatMap((s) =>
      (bySkill.get(s.id) ?? []).map((path) => ({ path, skill_id: s.id, skill_name: s.name })),
    );
    return { paths, inherited };
  }

  async putAgent(workspaceId: string, agentId: string, paths: string[]): Promise<AgentContext> {
    if (!(await this.deps.store.agentExists(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    await this.deps.store.setAgentPaths(agentId, paths);
    return this.getAgent(workspaceId, agentId);
  }

  async getSkill(workspaceId: string, skillId: string): Promise<SkillContext> {
    if (!(await this.deps.store.skillExists(workspaceId, skillId))) {
      throw new NotFoundError('Skill not found');
    }
    return { paths: await this.deps.store.getSkillPaths(skillId) };
  }

  async putSkill(workspaceId: string, skillId: string, paths: string[]): Promise<SkillContext> {
    if (!(await this.deps.store.skillExists(workspaceId, skillId))) {
      throw new NotFoundError('Skill not found');
    }
    await this.deps.store.setSkillPaths(skillId, paths);
    return { paths: await this.deps.store.getSkillPaths(skillId) };
  }

  // ---- review run --------------------------------------------------------------------

  /**
   * Resolve the documents one run injects: agent attachments, then each effective skill's,
   * deduped; current text read from the PR repo's clone; each cut to the per-document cap;
   * the whole block kept within the block cap (text tokens). Never throws for a bad
   * document — it is reported in `skipped` and the run goes on.
   */
  async forRun(input: {
    agentId: string;
    skills: { id: string }[];
    clonePath: string | null;
  }): Promise<RunContext> {
    const agentPaths = await this.deps.store.getAgentPaths(input.agentId);
    const bySkill = await this.deps.store.skillPaths(input.skills.map((s) => s.id));
    const paths = orderRunDocs(
      agentPaths,
      input.skills.map((s) => bySkill.get(s.id) ?? []),
    );
    const empty: RunContext = { docs: [], read: [], skipped: [], attachedCount: paths.length };
    if (paths.length === 0) return empty;
    const { clonePath } = input;
    if (!clonePath) {
      return { ...empty, skipped: paths.map((path) => ({ path, reason: 'not_cloned' as const })) };
    }

    const count = (t: string) => this.deps.tokens.count(t);
    const skipped: RunContext['skipped'] = [];
    const loaded = await Promise.all(
      paths.map(async (path) => ({
        path,
        res: await this.deps.readText(clonePath, path, { maxBytes: MAX_DOC_BYTES }),
      })),
    );
    const candidates: { path: string; text: string; tokens: number; truncated: boolean }[] = [];
    for (const { path, res } of loaded) {
      if (!res.ok) {
        skipped.push({ path, reason: res.reason });
        continue;
      }
      const cut = truncateToTokens(res.text, MAX_DOC_TOKENS, count);
      candidates.push({ path, text: cut.text, tokens: count(cut.text), truncated: cut.truncated });
    }
    const { kept, overLimit } = applyBudget(candidates, MAX_BLOCK_TOKENS);
    for (const d of kept) if (d.truncated) skipped.push({ path: d.path, reason: 'truncated' });
    for (const path of overLimit) skipped.push({ path, reason: 'over_limit' });

    return {
      docs: kept.map((d) => ({ path: d.path, text: d.text, ...(d.truncated ? { truncated: true } : {}) })),
      read: kept.map((d) => ({ path: d.path, tokens: d.tokens })),
      skipped,
      attachedCount: paths.length,
    };
  }

  /**
   * Documents for a PR brief: attachments of every enabled agent (agents by creation order, each
   * agent's own paths then its effective skills'), each path once. Same per-document cap as a run, no
   * block cap (the brief's own token budget applies). Never throws for a bad document.
   */
  async forBrief(input: { workspaceId: string; clonePath: string | null }): Promise<BriefContext> {
    const agentIds = await this.deps.store.enabledAgentIds(input.workspaceId);
    const perAgent: string[] = [];
    for (const agentId of agentIds) {
      const own = await this.deps.store.getAgentPaths(agentId);
      const skills = await this.deps.skills.effectiveSkills(agentId);
      const bySkill = await this.deps.store.skillPaths(skills.map((s) => s.id));
      perAgent.push(...orderRunDocs(own, skills.map((s) => bySkill.get(s.id) ?? [])));
    }
    const paths = orderRunDocs(perAgent, []);
    if (paths.length === 0) return { docs: [], skipped: [] };
    const { clonePath } = input;
    if (!clonePath) {
      return { docs: [], skipped: paths.map((path) => ({ path, reason: 'not_cloned' as const })) };
    }
    const count = (t: string) => this.deps.tokens.count(t);
    const loaded = await Promise.all(
      paths.map(async (path) => ({
        path,
        res: await this.deps.readText(clonePath, path, { maxBytes: MAX_DOC_BYTES }),
      })),
    );
    const docs: ProjectContextDoc[] = [];
    const skipped: BriefContext['skipped'] = [];
    for (const { path, res } of loaded) {
      if (!res.ok) {
        skipped.push({ path, reason: res.reason });
        continue;
      }
      const cut = truncateToTokens(res.text, MAX_DOC_TOKENS, count);
      docs.push({ path, text: cut.text, ...(cut.truncated ? { truncated: true } : {}) });
    }
    return { docs, skipped };
  }

  // ---- internals ---------------------------------------------------------------------

  private async cloneOf(workspaceId: string, repoId: string): Promise<string> {
    const repo = await this.deps.store.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    if (!repo.clonePath) throw new RepoNotClonedError();
    return repo.clonePath;
  }

  /** Readable flag + token count of one scanned file, through the cache. */
  private async inspect(
    clonePath: string,
    doc: { path: string; size: number; mtimeMs: number },
  ): Promise<CachedDoc> {
    if (doc.size > MAX_DOC_BYTES) return { readable: false, tokens: null };
    const key = `${clonePath}\0${doc.path}\0${doc.size}\0${doc.mtimeMs}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const res = await this.deps.readText(clonePath, doc.path, { maxBytes: MAX_DOC_BYTES });
    const info: CachedDoc = res.ok
      ? { readable: true, tokens: this.deps.tokens.count(res.text) }
      : { readable: false, tokens: null };
    if (this.cache.size >= TOKEN_CACHE_MAX) this.cache.clear();
    this.cache.set(key, info);
    return info;
  }
}
