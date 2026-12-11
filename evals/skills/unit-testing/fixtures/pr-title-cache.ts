import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 120);
}

export async function getPrTitle(repo: string, number: number, cacheDir: string): Promise<string> {
  const file = path.join(cacheDir, `${repo.replace('/', '__')}-${number}.txt`);
  try {
    return await readFile(file, 'utf8');
  } catch {}
  const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${number}`, {
    headers: { accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} for ${repo}#${number}`);
  const body = (await res.json()) as { title?: unknown };
  if (typeof body.title !== 'string') throw new Error('missing title');
  const title = normalizeTitle(body.title);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, title, 'utf8');
  return title;
}
