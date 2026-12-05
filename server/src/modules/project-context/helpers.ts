import type { ContextDocType, ContextDocPath } from '@devdigest/shared';
import { DOC_TYPES, LOG_PREFIX } from './constants.js';

/**
 * Pure domain helpers for project context: glob matching, type rule, run ordering,
 * truncation and the token budget. No I/O — `count` (the tokenizer) is passed in.
 */

// ---- search roots (glob → RegExp) ----------------------------------------------------

/** Escape a literal for use inside a RegExp. */
const esc = (s: string) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');

/** Translate one glob (`**`, `*`, `?`, `{a,b}`) into a RegExp source. Dot segments match too. */
function globToSource(glob: string): string {
  let out = '';
  let braceDepth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          out += '(?:.*/)?'; // `**/` — zero or more directories
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') {
      out += '[^/]';
    } else if (c === '{') {
      braceDepth++;
      out += '(?:';
    } else if (c === '}' && braceDepth > 0) {
      braceDepth--;
      out += ')';
    } else if (c === ',' && braceDepth > 0) {
      out += '|';
    } else {
      out += esc(c);
    }
  }
  return out + ')'.repeat(braceDepth);
}

/** Compile the configured search roots into one predicate over repo-relative posix paths. */
export function compileRoots(patterns: string[]): (relPath: string) => boolean {
  const res = patterns.map((p) => new RegExp(`^${globToSource(p)}$`));
  return (rel) => res.some((re) => re.test(rel));
}

// ---- document type -------------------------------------------------------------------

/** The folder segment nearest to the file that is `specs`, `docs` or `insights`; else `docs`. */
export function docTypeOf(path: ContextDocPath | string): ContextDocType {
  const dirs = path.split('/').slice(0, -1);
  for (let i = dirs.length - 1; i >= 0; i--) {
    const seg = dirs[i]!;
    if ((DOC_TYPES as readonly string[]).includes(seg)) return seg as ContextDocType;
  }
  return 'docs';
}

// ---- run ordering --------------------------------------------------------------------

/**
 * A run's documents: the agent's attachments in saved order, then each effective skill's
 * attachments (skills in link order, each in its saved order). A path appears once, at its
 * first occurrence.
 */
export function orderRunDocs(agentPaths: string[], skillPaths: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of [...agentPaths, ...skillPaths.flat()]) {
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

// ---- truncation ----------------------------------------------------------------------

/**
 * Cut `text` to at most `max` tokens (binary search over characters, using the injected
 * counter). A prefix of n characters never holds more than n tokens, so `max` characters
 * is always a feasible lower bound.
 */
export function truncateToTokens(
  text: string,
  max: number,
  count: (t: string) => number,
): { text: string; truncated: boolean } {
  if (count(text) <= max) return { text, truncated: false };
  let lo = Math.min(max, text.length);
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (count(text.slice(0, mid)) <= max) lo = mid;
    else hi = mid - 1;
  }
  // never end on half of a surrogate pair
  const last = text.charCodeAt(lo - 1);
  if (lo > 0 && last >= 0xd800 && last <= 0xdbff) lo--;
  return { text: text.slice(0, lo), truncated: true };
}

// ---- budget --------------------------------------------------------------------------

/**
 * Keep documents while their summed tokens stay within `maxBlock`. The first document that
 * would push the sum over the limit, and every later one, is left out (`over_limit`).
 */
export function applyBudget<T extends { path: string; tokens: number }>(
  docs: T[],
  maxBlock: number,
): { kept: T[]; overLimit: string[] } {
  const kept: T[] = [];
  let sum = 0;
  let i = 0;
  for (; i < docs.length; i++) {
    const d = docs[i]!;
    if (sum + d.tokens > maxBlock) break;
    sum += d.tokens;
    kept.push(d);
  }
  return { kept, overLimit: docs.slice(i).map((d) => d.path) };
}

// ---- Live Log ------------------------------------------------------------------------

/** The run's single project-context log line. */
export function formatContextLog(
  injected: number,
  tokens: number,
  skipped: { path: string; reason: string }[],
): string {
  const tail =
    skipped.length > 0 ? ` · skipped: ${skipped.map((s) => `${s.path} (${s.reason})`).join(', ')}` : '';
  return `${LOG_PREFIX} ${injected} doc${injected === 1 ? '' : 's'} · ${tokens} tok${tail}`;
}
