import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './config.js';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';
import { runBus, type RunBus } from './sse.js';
import { LocalSecretsProvider } from '../adapters/secrets/local.js';
import { LocalNoAuthProvider } from '../adapters/auth/local.js';
import { OctokitGitHubClient } from '../adapters/github/octokit.js';
import { SimpleGitClient } from '../adapters/git/simple-git.js';
import { RipgrepCodeIndex } from '../adapters/codeindex/ripgrep.js';
import { OpenAIProvider } from '../adapters/llm/openai.js';
import { AnthropicProvider } from '../adapters/llm/anthropic.js';
import { OpenAIEmbedder } from '../adapters/embedder/openai.js';
import { OpenRouterProvider } from '@devdigest/reviewer-core';
import { estimateCost } from '../adapters/llm/pricing.js';
import { PriceBook } from './price-book.js';
import { ConfigError, NotFoundError } from './errors.js';
import { AgentsRepository } from '../modules/agents/repository.js';
import { ReviewRepository } from '../modules/reviews/repository.js';
import { SkillsRepository } from '../modules/skills/repository.js';
import { SkillsService } from '../modules/skills/service.js';
import type { RepoIntel } from '../modules/repo-intel/types.js';
import { RepoIntelService } from '../modules/repo-intel/service.js';
import { type DepGraph, DepCruiseGraph } from '../adapters/depgraph/index.js';
import { type Tokenizer, TiktokenTokenizer } from '../adapters/tokenizer/index.js';
import { SafeLinkFetcher } from '../adapters/http/safe-fetch.js';
import { readContainedFile, readContainedText } from './contained-read.js';
import { IntentRepository } from '../modules/intent/repository.js';
import { IntentService } from '../modules/intent/service.js';
import type { LinkFetcher } from '../modules/intent/types.js';
import { SmartDiffRepository } from '../modules/smart-diff/repository.js';
import { SmartDiffService } from '../modules/smart-diff/service.js';
import { BlastRepository } from '../modules/blast/repository.js';
import { BlastService, PriorPrsService } from '../modules/blast/service.js';
import { BFS_DEPTH, MAX_CALLERS_PER_SYMBOL } from '../modules/repo-intel/constants.js';
import { ProjectContextRepository } from '../modules/project-context/repository.js';
import { ProjectContextService } from '../modules/project-context/service.js';
import { scanCloneDocs } from '../adapters/clone-docs/index.js';
import { BriefRepository } from '../modules/brief/repository.js';
import { BriefService } from '../modules/brief/service.js';
import { loadDiff } from '../modules/reviews/diff-loader.js';
import { EvalRepository } from '../modules/eval/repository.js';
import { EvalService } from '../modules/eval/service.js';
import { parseUnifiedDiff } from '../adapters/git/diff-parser.js';
import { resolveFeatureModel } from '../modules/settings/feature-models.js';
import { CiRepository } from '../modules/ci/repository.js';
import { CiExportService } from '../modules/ci/service.js';
import { CiSyncService } from '../modules/ci/sync-service.js';
import type { RunnerBundle } from '../modules/ci/ports.js';
import { FsRunnerBundle } from '../adapters/runner-bundle/fs.js';

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
  /** Intent layer external-link fetcher — tests inject a mock (never the network). */
  linkFetcher?: LinkFetcher;
  /** Export to CI: the built agent-runner script — tests inject a fixed text (or `null`-reading stub). */
  runnerBundle?: RunnerBundle;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: GitClient;
  private _github?: GitHubClient;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repositories for cross-cutting entities (agents, reviews/pulls,
  // runs). Constructed here, in the composition root, so consuming modules use
  // `container.agentsRepo` instead of reaching into another module's folder.
  private _agentsRepo?: AgentsRepository;
  private _reviewRepo?: ReviewRepository;
  private _skillsService?: SkillsService;
  private _repoIntel?: RepoIntel;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;
  private _linkFetcher?: LinkFetcher;
  private _intentService?: IntentService;
  private _smartDiffService?: SmartDiffService;
  private _blastService?: BlastService;
  private _priorPrsService?: PriorPrsService;
  private _projectContextService?: ProjectContextService;
  private _briefService?: BriefService;
  private _evalService?: EvalService;
  private _runnerBundle?: RunnerBundle;
  private _ciRepository?: CiRepository;
  private _ciExportService?: CiExportService;
  private _ciSyncService?: CiSyncService;

  constructor(config: AppConfig, db: Db, private overrides: ContainerOverrides = {}) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): GitClient {
    if (this.overrides.git) return this.overrides.git;
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  get agentsRepo(): AgentsRepository {
    return (this._agentsRepo ??= new AgentsRepository(this.db));
  }

  get reviewRepo(): ReviewRepository {
    return (this._reviewRepo ??= new ReviewRepository(this.db));
  }

  /** Skills use cases, for modules that create skills (conventions extractor). */
  get skillsService(): SkillsService {
    this._skillsService ??= new SkillsService(new SkillsRepository(this.db), this.tokenizer);
    return this._skillsService;
  }

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    if (this.overrides.repoIntel) return this.overrides.repoIntel;
    this._repoIntel ??= new RepoIntelService(this);
    return this._repoIntel;
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken) for the repo-map budget search. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /** SSRF-guarded fetcher for external links in a PR body (intent layer). */
  get linkFetcher(): LinkFetcher {
    if (this.overrides.linkFetcher) return this.overrides.linkFetcher;
    this._linkFetcher ??= new SafeLinkFetcher();
    return this._linkFetcher;
  }

  /** Intent layer use cases (classify a PR's intent, read it for a review run). */
  get intentService(): IntentService {
    this._intentService ??= new IntentService({
      store: new IntentRepository(this.db),
      loadDiff: async (workspaceId, prId) => {
        const pull = await this.reviewRepo.getPull(workspaceId, prId);
        if (!pull) throw new NotFoundError('Pull request not found');
        const repo = await this.reviewRepo.getRepo(pull.repoId);
        if (!repo) throw new NotFoundError('Repo not found');
        return loadDiff(this, this.reviewRepo, workspaceId, pull, repo);
      },
      github: () => this.github(),
      readFile: (root, rel) => readContainedFile(root, rel),
      linkFetcher: this.linkFetcher,
      linkFetchEnabled: this.config.intentLinkFetch,
      resolveModel: async (workspaceId) => {
        const choice = await resolveFeatureModel(this, workspaceId, 'review_intent');
        return { provider: choice.provider, llm: await this.llm(choice.provider), model: choice.model };
      },
      tokenizer: this.tokenizer,
    });
    return this._intentService;
  }

  /** Smart diff read model (role-grouped files + finding lines; no LLM). */
  get smartDiffService(): SmartDiffService {
    this._smartDiffService ??= new SmartDiffService(new SmartDiffRepository(this.db));
    return this._smartDiffService;
  }

  /** Blast radius read model (precomputed repo-intel index; no LLM, no reparse). */
  get blastService(): BlastService {
    this._blastService ??= new BlastService({
      store: new BlastRepository(this.db),
      repoIntel: this.repoIntel,
      repoIntelEnabled: this.config.repoIntelEnabled,
      limits: { max_callers_per_symbol: MAX_CALLERS_PER_SYMBOL, bfs_depth: BFS_DEPTH },
      now: Date.now,
    });
    return this._blastService;
  }

  /** Prior PRs touching a PR's files (GitHub GraphQL behind an in-memory TTL cache). */
  get priorPrsService(): PriorPrsService {
    this._priorPrsService ??= new PriorPrsService({
      store: new BlastRepository(this.db),
      github: () => this.github(),
      now: Date.now,
    });
    return this._priorPrsService;
  }

  /** Project Context (M5): clone documents, agent/skill attachments, per-run injection. */
  get projectContextService(): ProjectContextService {
    this._projectContextService ??= new ProjectContextService({
      store: new ProjectContextRepository(this.db),
      scan: scanCloneDocs,
      readText: readContainedText,
      skills: this.agentsRepo,
      tokens: this.tokenizer,
      roots: this.config.contextSearchRoots,
    });
    return this._projectContextService;
  }

  /** PR brief (SPEC-02): one `risk_brief` call over facts gathered by code, grounded, stored per PR. */
  get briefService(): BriefService {
    this._briefService ??= new BriefService({
      store: new BriefRepository(this.db),
      intent: async (workspaceId, prId) => (await this.intentService.get(workspaceId, prId)).intent,
      linkedIssues: (workspaceId, prId) => this.intentService.linkedIssues(workspaceId, prId),
      blast: (workspaceId, prId) => this.blastService.get(workspaceId, prId),
      projectDocs: (input) => this.projectContextService.forBrief(input),
      resolveModel: async (workspaceId) => {
        const choice = await resolveFeatureModel(this, workspaceId, 'risk_brief');
        return {
          provider: choice.provider,
          model: choice.model,
          llm: () => this.llm(choice.provider),
        };
      },
      tokenizer: this.tokenizer,
      now: Date.now,
    });
    return this._briefService;
  }

  /** Eval pipeline (SPEC-03): curated cases per agent, snapshot runs scored in code. */
  get evalService(): EvalService {
    this._evalService ??= new EvalService({
      store: new EvalRepository(this.db),
      agents: this.agentsRepo,
      parseDiff: parseUnifiedDiff,
      llm: (provider) => this.llm(provider),
      now: () => new Date(),
    });
    return this._evalService;
  }

  /** The built agent-runner script that Export to CI commits into a repository. */
  get runnerBundle(): RunnerBundle {
    if (this.overrides.runnerBundle) return this.overrides.runnerBundle;
    this._runnerBundle ??= new FsRunnerBundle(this.config.runnerBundlePath);
    return this._runnerBundle;
  }

  /** Export to CI (SPEC-04): preview, open a PR, zip. Cached: its per-repository export lock is shared across requests. */
  get ciExportService(): CiExportService {
    this._ciExportService ??= new CiExportService({
      store: (this._ciRepository ??= new CiRepository(this.db)),
      agents: this.agentsRepo,
      github: () => this.github(),
      runnerBundle: this.runnerBundle,
      now: () => new Date(),
    });
    return this._ciExportService;
  }

  /** CI run lists and Refresh (SPEC-04): results are pulled from the GitHub Actions API, never pushed. */
  get ciSyncService(): CiSyncService {
    this._ciSyncService ??= new CiSyncService({
      store: (this._ciRepository ??= new CiRepository(this.db)),
      agents: this.agentsRepo,
      github: () => this.github(),
      now: () => new Date(),
    });
    return this._ciSyncService;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    if (this._github) return this._github;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
    this._github = new OctokitGitHubClient(token);
    return this._github;
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new ConfigError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new ConfigError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new ConfigError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new ConfigError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._embedder = undefined;
  }
}
