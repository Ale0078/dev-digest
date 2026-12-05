import type { PrBriefRecord, PrBriefResponse } from '@devdigest/shared';
import { StoredPrBrief } from '@devdigest/shared';
import {
  fitBriefInput,
  generateBrief,
  groundBrief,
  type BriefFileFact,
  type BriefPromptInput,
} from '@devdigest/reviewer-core';
import {
  AppError,
  ConfigError,
  ExternalServiceError,
  NotFoundError,
  ValidationError,
} from '../../platform/errors.js';
import { classifyFile } from '../smart-diff/classify.js';
import { CALL_NAME, MAX_INPUT_TOKENS } from './constants.js';
import {
  blastStatus,
  blastToContract,
  buildInventory,
  hunkRanges,
  isStale,
  issueForPrompt,
  readStored,
  type BlastView,
} from './helpers.js';
import type {
  BriefBlastResult,
  BriefDeps,
  BriefIssue,
  BriefLogger,
  BriefProjectDocs,
  BriefPull,
} from './types.js';

/**
 * PR brief use cases. Facts are gathered by code, ONE `risk_brief` structured call writes the
 * summary, risks and review focus, and code grounds the output before it is stored.
 * Only `generate` calls the model; `get` only reads.
 */
export class BriefService {
  constructor(private deps: BriefDeps) {}

  private async pull(workspaceId: string, prId: string): Promise<BriefPull> {
    const pull = await this.deps.store.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return pull;
  }

  private toRecord(stored: StoredPrBrief, pull: BriefPull): PrBriefRecord {
    return { ...stored, pr_id: pull.id, stale: isStale(stored.head_sha, pull.headSha) };
  }

  async get(workspaceId: string, prId: string): Promise<PrBriefResponse> {
    const pull = await this.pull(workspaceId, prId);
    const stored = readStored(await this.deps.store.get(prId));
    return { brief: stored ? this.toRecord(stored, pull) : null };
  }

  async generate(workspaceId: string, prId: string, log?: BriefLogger): Promise<PrBriefRecord> {
    const started = this.deps.now();
    const meta: {
      provider: string | null;
      model: string | null;
      attempts: number | null;
      estTokensIn: number | null;
      tokensIn: number | null;
      tokensOut: number | null;
      costUsd: number | null;
      inputs: { kind: string; ref: string; status: string; tokens: number }[];
    } = {
      provider: null,
      model: null,
      attempts: null,
      estTokensIn: null,
      tokensIn: null,
      tokensOut: null,
      costUsd: null,
      inputs: [],
    };
    let outcome = 'ok';
    try {
      return await this.run(workspaceId, prId, started, meta);
    } catch (err) {
      outcome = err instanceof AppError ? err.code : 'error';
      throw err;
    } finally {
      // Metadata only: never PR, issue, document or intent text.
      log?.info({ call: CALL_NAME, prId, ...meta, outcome }, 'brief: generation ended');
    }
  }

  private async run(
    workspaceId: string,
    prId: string,
    started: number,
    meta: {
      provider: string | null;
      model: string | null;
      attempts: number | null;
      estTokensIn: number | null;
      tokensIn: number | null;
      tokensOut: number | null;
      costUsd: number | null;
      inputs: { kind: string; ref: string; status: string; tokens: number }[];
    },
  ): Promise<PrBriefRecord> {
    const pull = await this.pull(workspaceId, prId);
    const rows = await this.deps.store.listFiles(pull.id);
    if (rows.length === 0) {
      throw new ValidationError('This pull request has no changed files, so there is nothing to brief.');
    }

    const choice = await this.deps.resolveModel(workspaceId);
    meta.provider = choice.provider;
    meta.model = choice.model;
    let llm;
    try {
      llm = await choice.llm();
    } catch (err) {
      if (!(err instanceof ConfigError)) throw err;
      throw new ConfigError(`No API key for ${choice.provider} (${CALL_NAME}). Add it in Settings.`);
    }

    const files: BriefFileFact[] = rows.map((r) => ({
      path: r.path,
      additions: r.additions,
      deletions: r.deletions,
      role: classifyFile(r.path),
      ranges: hunkRanges(r.patch),
    }));

    const [intent, issues, blastRes, docs] = await Promise.all([
      this.deps.intent(workspaceId, pull.id).catch(() => null),
      this.deps.linkedIssues(workspaceId, pull.id).catch((): BriefIssue[] => []),
      this.deps
        .blast(
          pull.repo.id,
          rows.map((r) => r.path),
        )
        .catch((): BriefBlastResult | null => null),
      this.deps
        .projectDocs({ workspaceId, clonePath: pull.repo.clonePath })
        .catch((): BriefProjectDocs => ({ docs: [], skipped: [] })),
    ]);

    const status = blastStatus(blastRes);
    const view: BlastView | null =
      blastRes && status.status !== 'missing' ? blastToContract(blastRes) : null;
    const intentStale = intent?.stale ?? false;

    const input: BriefPromptInput = {
      title: pull.title,
      description: pull.body ?? '',
      intent: intent
        ? {
            intent: {
              summary: intent.summary,
              in_scope: intent.in_scope,
              out_of_scope: intent.out_of_scope,
              risk_areas: intent.risk_areas,
            },
            confidence: intent.confidence,
            stale: intentStale,
          }
        : null,
      blast: view ? { summary: view.blast.summary, files: view.files } : null,
      files,
      issues: issues.filter((i) => i.status === 'fetched').map(issueForPrompt),
      docs: docs.docs,
    };
    const fit = fitBriefInput(input, {
      maxTokens: MAX_INPUT_TOKENS,
      count: (t) => this.deps.tokenizer.count(t),
    });
    meta.estTokensIn = fit.totalTokens;

    const inventory = buildInventory({
      parts: fit.parts,
      dropped: fit.dropped,
      intent,
      intentStale,
      blast: status,
      issues,
      docs,
      cutDocs: new Set(docs.docs.filter((d) => d.truncated).map((d) => d.path)),
    });
    meta.inputs = inventory.map((i) => ({ kind: i.kind, ref: i.ref, status: i.status, tokens: i.tokens }));

    let res;
    try {
      res = await generateBrief({
        llm,
        model: choice.model,
        messages: fit.messages,
        sessionId: `${pull.repo.owner}/${pull.repo.name}#${pull.number}:brief`,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      const reason = err instanceof Error ? err.message : String(err);
      throw new ExternalServiceError(`The brief model call (${CALL_NAME}) failed: ${reason}`);
    }
    meta.attempts = res.attempts;
    meta.tokensIn = res.tokensIn;
    meta.tokensOut = res.tokensOut;
    meta.costUsd = res.costUsd;

    const grounded = groundBrief(res.data, {
      prRanges: new Map(files.map((f) => [f.path, f.ranges])),
      blastFiles: new Set(view?.files ?? []),
    });

    const now = this.deps.now();
    const stored = StoredPrBrief.parse({
      summary: grounded.summary,
      ...(view ? { blast: view.blast } : {}),
      risks: { risks: grounded.risks },
      review_focus: grounded.review_focus,
      head_sha: pull.headSha,
      provider: choice.provider,
      model: res.model,
      attempts: res.attempts,
      tokens_in: res.tokensIn,
      tokens_out: res.tokensOut,
      cost_usd: res.costUsd,
      generation_ms: Math.max(0, Math.round(now - started)),
      generated_at: new Date(now).toISOString(),
      inputs: inventory,
    });
    await this.deps.store.put(pull.id, stored);
    return this.toRecord(stored, pull);
  }
}
