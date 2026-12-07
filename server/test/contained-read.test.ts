import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readContainedFile, readContainedText } from '../src/platform/contained-read.js';
import { parseChangedFiles } from '../src/adapters/astgrep/index.js';

/**
 * S6 — a cloned repo is untrusted: a committed symlink must never let a read
 * escape the clone (into ~/.devdigest/secrets.json, .env, …).
 */
describe('readContainedFile', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    // Parseable TS, so a leaked read would surface as an extra symbol.
    await writeFile(join(base, 'secret.env'), 'export function leakedSecret() { return 1; }\n');
    await writeFile(join(clone, 'src', 'ok.ts'), 'export const ok = 1;\n');
    await symlink(join(base, 'secret.env'), join(clone, 'src', 'evil.ts'));
    await symlink('ok.ts', join(clone, 'src', 'alias.ts'));
    await writeFile(join(clone, 'big.txt'), 'x'.repeat(64));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads a regular file inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/ok.ts')).toBe('export const ok = 1;\n');
  });

  it('follows a symlink that stays inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/alias.ts')).toBe('export const ok = 1;\n');
  });

  it('refuses a symlink pointing outside the clone', async () => {
    expect(await readContainedFile(clone, 'src/evil.ts')).toBeNull();
  });

  it('refuses ../ traversal, absolute paths, directories and oversize files', async () => {
    expect(await readContainedFile(clone, '../secret.env')).toBeNull();
    expect(await readContainedFile(clone, join(base, 'secret.env'))).toBeNull();
    expect(await readContainedFile(clone, 'src')).toBeNull();
    expect(await readContainedFile(clone, 'big.txt', { maxBytes: 10 })).toBeNull();
    expect(await readContainedFile(clone, 'missing.ts')).toBeNull();
  });

  it('the diff-scoped ast-grep parse skips an escaping symlink', async () => {
    const both = await parseChangedFiles(clone, ['src/ok.ts', 'src/evil.ts']);
    const okOnly = await parseChangedFiles(clone, ['src/ok.ts']);
    expect(both.symbols).toEqual(okOnly.symbols);
    expect(JSON.stringify(both)).not.toContain('leakedSecret');
  });
});

describe('readContainedText', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-text-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'specs'), { recursive: true });
    await writeFile(join(base, 'secret.md'), 'TOP SECRET');
    await writeFile(join(clone, 'specs/ok.md'), '# Ok\nhéllo\n');
    await writeFile(join(clone, 'specs/bad-utf8.md'), Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]));
    await writeFile(join(clone, 'specs/nul.md'), 'a\0b');
    await writeFile(join(clone, 'specs/big.md'), 'x'.repeat(64));
    await symlink(join(base, 'secret.md'), join(clone, 'specs/evil.md'));
    await symlink('missing-target.md', join(clone, 'specs/dangling.md'));
  });
  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads valid UTF-8 inside the clone', async () => {
    expect(await readContainedText(clone, 'specs/ok.md')).toEqual({ ok: true, text: '# Ok\nhéllo\n' });
  });

  it('tells a missing file from an unreadable one', async () => {
    expect(await readContainedText(clone, 'specs/nope.md')).toEqual({ ok: false, reason: 'missing' });
    expect(await readContainedText(clone, 'nodir/nope.md')).toEqual({ ok: false, reason: 'missing' });
    expect(await readContainedText(clone, 'specs/bad-utf8.md')).toEqual({ ok: false, reason: 'not_readable' });
    expect(await readContainedText(clone, 'specs/nul.md')).toEqual({ ok: false, reason: 'not_readable' });
    expect(await readContainedText(clone, 'specs/big.md', { maxBytes: 10 })).toEqual({
      ok: false,
      reason: 'not_readable',
    });
    expect(await readContainedText(clone, 'specs')).toEqual({ ok: false, reason: 'not_readable' });
  });

  it('refuses an escape and never returns its content', async () => {
    for (const rel of ['specs/evil.md', '../secret.md', join(base, 'secret.md')]) {
      const r = await readContainedText(clone, rel);
      expect(r).toEqual({ ok: false, reason: 'not_readable' });
      expect(JSON.stringify(r)).not.toContain('SECRET');
    }
  });
});
