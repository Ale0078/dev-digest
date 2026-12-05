/**
 * clone-docs adapter — lists the files of a clone that match the project-context search
 * roots. A clone is untrusted input: symlinks (files and directories) are never followed,
 * `node_modules` and `.git` are never entered, dot-directories ARE walked
 * (`.devdigest/specs/...`). Paths are posix-style and sorted so results are stable.
 */
import { readdir, stat } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface ScannedDoc {
  /** Repo-relative posix path. */
  path: string;
  size: number;
  mtimeMs: number;
}

const SKIPPED_DIRS = new Set(['node_modules', '.git']);

export async function scanCloneDocs(
  root: string,
  match: (relPath: string) => boolean,
): Promise<ScannedDoc[]> {
  const out: ScannedDoc[] = [];
  await walk(root, root, match, out);
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return out;
}

async function walk(
  root: string,
  dir: string,
  match: (relPath: string) => boolean,
  out: ScannedDoc[],
): Promise<void> {
  let entries: Dirent[];
  try {
    entries = (await readdir(dir, { withFileTypes: true })) as Dirent[];
  } catch {
    return; // unreadable directory — skip, keep listing the rest
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      await walk(root, join(dir, entry.name), match, out);
      continue;
    }
    if (!entry.isFile()) continue;
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join('/');
    if (!match(rel)) continue;
    try {
      const info = await stat(full);
      out.push({ path: rel, size: info.size, mtimeMs: info.mtimeMs });
    } catch {
      // vanished between readdir and stat — skip
    }
  }
}
