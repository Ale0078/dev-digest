import {
  StoredPrBrief,
  type BlastRadius,
  type BriefInput,
  type BriefInputStatus,
  type PrIntentRecord,
} from '@devdigest/shared';
import type { BriefInputKind } from '@devdigest/shared';
import { MAX_BLAST_FILES, MAX_CALLERS_PER_SYMBOL, REASON } from './constants.js';
import type { BriefBlastResult, BriefIssue, BriefProjectDocs } from './types.js';

/** Pure helpers of the brief module (no I/O). */

/**
 * New-side hunk ranges from the `@@ -a,b +c,d @@` headers only. Every other line (code bodies
 * included) is ignored, so no code text can leak. A missing count means 1.
 */
export function hunkRanges(patch: string | null): { start: number; count: number }[] {
  if (!patch) return [];
  const out: { start: number; count: number }[] = [];
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@')) continue;
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!m) continue;
    out.push({ start: Number(m[1]), count: m[2] === undefined ? 1 : Number(m[2]) });
  }
  return out;
}

export interface BlastView {
  blast: BlastRadius;
  /** Distinct caller files, in first-seen order (capped). */
  files: string[];
}

/** Map the repo-intel result onto the `BlastRadius` contract; the summary is built in code. */
export function blastToContract(r: BriefBlastResult): BlastView {
  const callerFiles: string[] = [];
  for (const c of r.callers) if (!callerFiles.includes(c.file)) callerFiles.push(c.file);
  const summary =
    `${r.changedSymbols.length} changed symbols · ${r.callers.length} callers in ` +
    `${callerFiles.length} files · ${r.impactedEndpoints.length} endpoints`;
  const downstream = r.changedSymbols
    .map((s) => {
      const callers = r.callers.filter((c) => c.viaSymbol === s.name);
      const files = new Set(callers.map((c) => c.file));
      return {
        symbol: s.name,
        callers: callers
          .slice(0, MAX_CALLERS_PER_SYMBOL)
          .map((c) => ({ name: c.symbol, file: c.file, line: c.line })),
        endpoints_affected: [
          ...new Set([...files].flatMap((f) => r.factsByFile?.[f]?.endpoints ?? [])),
        ],
        crons_affected: [...new Set([...files].flatMap((f) => r.factsByFile?.[f]?.crons ?? []))],
      };
    })
    .filter((d) => d.callers.length > 0);
  return {
    blast: {
      changed_symbols: r.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
      downstream,
      summary,
    },
    files: callerFiles.slice(0, MAX_BLAST_FILES),
  };
}

export interface BlastStatus {
  status: Extract<BriefInputStatus, 'used' | 'degraded' | 'missing'>;
  reason: string | null;
}

/** `null` = the call threw. A result with data counts as `degraded` when flagged; no changed symbols = missing. */
export function blastStatus(r: BriefBlastResult | null): BlastStatus {
  if (!r) return { status: 'missing', reason: REASON.blastFailed };
  if (r.changedSymbols.length === 0) return { status: 'missing', reason: REASON.blastNoSymbols };
  if (r.degraded) return { status: 'degraded', reason: REASON.blastDegraded };
  return { status: 'used', reason: null };
}

/** True when the stored head SHA differs from the PR's current one. */
export const isStale = (storedHeadSha: string, pullHeadSha: string): boolean =>
  storedHeadSha !== pullHeadSha;

/** Stored JSON → `StoredPrBrief`, or null when it does not match the current contract. */
export function readStored(json: unknown): StoredPrBrief | null {
  const parsed = StoredPrBrief.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** The issue as the prompt block wants it: the title is printed by the block, so cut it from the text. */
export function issueForPrompt(i: BriefIssue): { ref: string; title: string; text: string } {
  const title = i.title ?? '';
  const text = title && i.text.startsWith(title) ? i.text.slice(title.length).replace(/^\s+/, '') : i.text;
  return { ref: i.ref, title, text };
}

export interface InventoryInput {
  /** Parts still in the prompt (from `fitBriefInput`). */
  parts: { kind: BriefInputKind; ref: string; tokens: number }[];
  dropped: { kind: BriefInputKind; ref: string }[];
  intent: PrIntentRecord | null;
  intentStale: boolean;
  blast: BlastStatus;
  issues: BriefIssue[];
  docs: BriefProjectDocs;
  /** Paths of the documents that were cut by the per-document cap. */
  cutDocs: Set<string>;
}

const skipReason = {
  missing: REASON.docMissing,
  not_readable: REASON.docNotReadable,
  not_cloned: REASON.docNotCloned,
} as const;

/** The input inventory of one generation (AC-14 to AC-19). Reasons never carry input text. */
export function buildInventory(i: InventoryInput): BriefInput[] {
  const out: BriefInput[] = [];
  const tokensOf = (kind: BriefInputKind, ref: string) =>
    i.parts.find((p) => p.kind === kind && p.ref === ref)?.tokens ?? 0;
  const droppedHas = (kind: BriefInputKind, ref: string) =>
    i.dropped.some((d) => d.kind === kind && d.ref === ref);
  const add = (
    kind: BriefInputKind,
    ref: string,
    status: BriefInputStatus,
    reason: string | null,
    tokens: number,
  ) => out.push({ kind, ref, status, reason, tokens });

  add('pr_title', 'title', 'used', null, tokensOf('pr_title', 'title'));
  if (droppedHas('pr_description', 'description')) {
    add('pr_description', 'description', 'truncated', REASON.budgetDropped, 0);
  } else if (i.parts.some((p) => p.kind === 'pr_description')) {
    add('pr_description', 'description', 'used', null, tokensOf('pr_description', 'description'));
  }

  if (!i.intent) add('intent', 'intent', 'missing', REASON.intentMissing, 0);
  else if (i.intentStale) add('intent', 'intent', 'stale', REASON.intentStale, tokensOf('intent', 'intent'));
  else add('intent', 'intent', 'used', null, tokensOf('intent', 'intent'));

  if (i.blast.status === 'missing') add('blast_radius', 'blast', 'missing', i.blast.reason, 0);
  else add('blast_radius', 'blast', i.blast.status, i.blast.reason, tokensOf('blast_radius', 'blast'));
  if (droppedHas('blast_files', 'blast-files')) {
    add('blast_files', 'blast-files', 'truncated', REASON.budgetDropped, 0);
  } else if (i.parts.some((p) => p.kind === 'blast_files')) {
    add('blast_files', 'blast-files', i.blast.status === 'degraded' ? 'degraded' : 'used', i.blast.reason, tokensOf('blast_files', 'blast-files'));
  }

  if (droppedHas('diff_stats', 'files')) {
    add('diff_stats', 'files', 'truncated', REASON.roleTotals, tokensOf('diff_stats', 'role-totals'));
  } else {
    add('diff_stats', 'files', 'used', null, tokensOf('diff_stats', 'files'));
  }

  for (const issue of i.issues) {
    if (issue.status === 'unavailable') {
      add('linked_issue', issue.ref, 'missing', issue.reason ?? REASON.issueFailed, 0);
    } else if (droppedHas('linked_issue', issue.ref)) {
      add('linked_issue', issue.ref, 'truncated', REASON.budgetDropped, 0);
    } else {
      add('linked_issue', issue.ref, 'used', null, tokensOf('linked_issue', issue.ref));
    }
  }

  for (const d of i.docs.docs) {
    if (droppedHas('project_doc', d.path)) add('project_doc', d.path, 'truncated', REASON.budgetDropped, 0);
    else if (i.cutDocs.has(d.path)) add('project_doc', d.path, 'truncated', REASON.docCut, tokensOf('project_doc', d.path));
    else add('project_doc', d.path, 'used', null, tokensOf('project_doc', d.path));
  }
  for (const s of i.docs.skipped) add('project_doc', s.path, 'missing', skipReason[s.reason], 0);
  return out;
}
