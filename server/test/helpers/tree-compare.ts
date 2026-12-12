import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

async function files(root: string, rel = ''): Promise<string[]> {
  const entries = await readdir(path.join(root, rel), { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) out.push(...(await files(root, r)));
    else out.push(r);
  }
  return out;
}

/**
 * Byte-compare two directory trees. Returns the sorted relative paths that
 * differ: present on one side only, or present on both with different bytes.
 */
export async function compareTrees(a: string, b: string): Promise<string[]> {
  const [fa, fb] = await Promise.all([files(a), files(b)]);
  const all = [...new Set([...fa, ...fb])].sort();
  const differing: string[] = [];
  for (const rel of all) {
    if (!fa.includes(rel) || !fb.includes(rel)) {
      differing.push(rel);
      continue;
    }
    const [x, y] = await Promise.all([readFile(path.join(a, rel)), readFile(path.join(b, rel))]);
    if (!x.equals(y)) differing.push(rel);
  }
  return differing;
}
