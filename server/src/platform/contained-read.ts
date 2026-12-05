import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

/** Upper bound for a single file read off a checkout (sources, configs, docs). */
export const MAX_CHECKOUT_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Read a repository-relative file from a clone, or `null` when it can't be
 * read safely. A cloned repo is untrusted input — it can commit a symlink such
 * as `src/config.ts -> ../../../.env` that a plain `readFile(join(clone, rel))`
 * follows straight out of the checkout and into prompts, traces and the index.
 * Here the path must resolve (after symlinks) inside the clone, be a regular
 * file, and be at most `maxBytes`.
 *
 * Returns `null` for every refusal (escape, missing, directory, too big,
 * unreadable) — callers treat "no content" as "skip this file".
 */
export async function readContainedFile(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<string | null> {
  const maxBytes = opts.maxBytes ?? MAX_CHECKOUT_FILE_BYTES;
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return null;
  try {
    const realRoot = await realpath(cloneRoot);
    const real = await realpath(resolve(realRoot, rel));
    if (real === realRoot || !real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) {
      return null;
    }
    const info = await stat(real);
    if (!info.isFile() || info.size > maxBytes) return null;
    return await readFile(real, 'utf8');
  } catch {
    return null;
  }
}

/** Why a document could not be read: absent from the clone, or present but unusable. */
export type ContainedTextResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'missing' | 'not_readable' };

/**
 * Like `readContainedFile`, but tells "missing" from "not readable" and only returns
 * valid UTF-8 text. `not_readable` covers: a path that escapes the clone (symlink,
 * absolute, NUL), a non-file, a file over `maxBytes`, invalid UTF-8, or a NUL byte.
 * `missing` is only a path that does not exist. Never returns content on a refusal.
 */
export async function readContainedText(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<ContainedTextResult> {
  const maxBytes = opts.maxBytes ?? MAX_CHECKOUT_FILE_BYTES;
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return { ok: false, reason: 'not_readable' };
  let real: string;
  try {
    const realRoot = await realpath(cloneRoot);
    try {
      real = await realpath(resolve(realRoot, rel));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      return { ok: false, reason: code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'not_readable' };
    }
    if (real === realRoot || !real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) {
      return { ok: false, reason: 'not_readable' };
    }
    const info = await stat(real);
    if (!info.isFile() || info.size > maxBytes) return { ok: false, reason: 'not_readable' };
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(real));
    if (text.includes('\0')) return { ok: false, reason: 'not_readable' };
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'not_readable' };
  }
}
