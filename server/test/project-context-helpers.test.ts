import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, parseSearchRoots } from '../src/platform/config.js';
import {
  applyBudget,
  compileRoots,
  docTypeOf,
  formatContextLog,
  orderRunDocs,
  truncateToTokens,
} from '../src/modules/project-context/helpers.js';
import { scanCloneDocs } from '../src/adapters/clone-docs/index.js';

const DEFAULT_ROOTS = '**/{specs,docs,insights}/**/*.md';
// A stand-in tokenizer: one token per 4 characters, like the heuristic fallback.
const count = (t: string) => Math.ceil(t.length / 4);

describe('rejects invalid PROJECT_CONTEXT_ROOTS', () => {
  it.each(['/etc/**/*.md', 'a/../**/*.md', '', 'docs/**/*.md;', 'C:\\x\\*.md'])('%j throws and names the setting', (raw) => {
    expect(() => loadConfig({ PROJECT_CONTEXT_ROOTS: raw } as NodeJS.ProcessEnv)).toThrow(
      /PROJECT_CONTEXT_ROOTS/,
    );
  });

  it('accepts the default and a `;`-separated list', () => {
    expect(loadConfig({} as NodeJS.ProcessEnv).contextSearchRoots).toEqual([DEFAULT_ROOTS]);
    expect(parseSearchRoots('docs/**/*.md; notes/*.md')).toEqual(['docs/**/*.md', 'notes/*.md']);
  });
});

describe('docTypeOf', () => {
  it('uses the nearest specs/docs/insights segment, else docs', () => {
    expect(docTypeOf('docs/specs/a.md')).toBe('specs');
    expect(docTypeOf('specs/docs/a.md')).toBe('docs');
    expect(docTypeOf('insights/x.md')).toBe('insights');
    expect(docTypeOf('guide/readme.md')).toBe('docs');
    expect(docTypeOf('a.md')).toBe('docs');
  });
});

describe('compileRoots', () => {
  const match = compileRoots([DEFAULT_ROOTS]);
  it('matches the default glob, including dot-directories and the repo top level', () => {
    expect(match('specs/a.md')).toBe(true);
    expect(match('.devdigest/specs/a.md')).toBe(true);
    expect(match('a/b/docs/c/d.md')).toBe(true);
    expect(match('insights/x.md')).toBe(true);
  });
  it('does not match other folders or extensions', () => {
    expect(match('src/app.md')).toBe(false);
    expect(match('docs/a.txt')).toBe(false);
    expect(match('README.md')).toBe(false);
    expect(match('mydocs/a.md')).toBe(false);
  });
  it('supports * and ? and several roots', () => {
    const m = compileRoots(['guide/*.md', 'n?tes/**/*.md']);
    expect(m('guide/readme.md')).toBe(true);
    expect(m('guide/sub/readme.md')).toBe(false);
    expect(m('notes/a/b.md')).toBe(true);
  });
});

describe('orderRunDocs', () => {
  it('puts agent docs first, then skills in order, deduped at the first occurrence', () => {
    expect(orderRunDocs(['b.md', 'a.md'], [['c.md', 'a.md'], ['d.md', 'b.md']])).toEqual([
      'b.md',
      'a.md',
      'c.md',
      'd.md',
    ]);
  });
});

describe('truncateToTokens', () => {
  it('leaves a short text alone', () => {
    expect(truncateToTokens('abcd', 10, count)).toEqual({ text: 'abcd', truncated: false });
  });
  it('cuts a 9,500-token text to 8,000 tokens', () => {
    const text = 'x'.repeat(9_500 * 4);
    const r = truncateToTokens(text, 8_000, count);
    expect(r.truncated).toBe(true);
    expect(count(r.text)).toBe(8_000);
  });
  it('never ends on half a surrogate pair', () => {
    const r = truncateToTokens('😀'.repeat(50), 10, (t) => t.length);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(10);
    expect(() => encodeURIComponent(r.text)).not.toThrow();
  });
});

describe('applyBudget', () => {
  const doc = (path: string, tokens: number) => ({ path, tokens });
  it('keeps three 8,000-token documents and leaves out the fourth', () => {
    const r = applyBudget([doc('1', 8000), doc('2', 8000), doc('3', 8000), doc('4', 8000)], 24_000);
    expect(r.kept.map((d) => d.path)).toEqual(['1', '2', '3']);
    expect(r.overLimit).toEqual(['4']);
  });
  it('stops at the first document that overflows, even if a later one would fit', () => {
    const r = applyBudget([doc('1', 20_000), doc('2', 8_000), doc('3', 100)], 24_000);
    expect(r.kept.map((d) => d.path)).toEqual(['1']);
    expect(r.overLimit).toEqual(['2', '3']);
  });
});

describe('formatContextLog', () => {
  it('writes counts and skipped documents with reasons', () => {
    expect(formatContextLog(2, 317, [{ path: 'a.md', reason: 'missing' }])).toBe(
      'project context: 2 docs · 317 tok · skipped: a.md (missing)',
    );
    expect(formatContextLog(1, 5, [])).toBe('project context: 1 doc · 5 tok');
  });
});

describe('scanCloneDocs', () => {
  it('lists matching files sorted, skips node_modules, .git and symlinks, walks dot-directories', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dd-scan-'));
    try {
      const clone = join(base, 'clone');
      for (const d of ['specs', 'docs/specs', '.devdigest/specs', 'node_modules/x/docs', '.git/specs']) {
        await mkdir(join(clone, d), { recursive: true });
      }
      await mkdir(join(base, 'outside/docs'), { recursive: true });
      await writeFile(join(base, 'outside/docs/leak.md'), 'leak');
      await writeFile(join(clone, 'specs/b.md'), 'b');
      await writeFile(join(clone, 'specs/a.md'), 'aa');
      await writeFile(join(clone, 'docs/specs/c.md'), 'c');
      await writeFile(join(clone, '.devdigest/specs/public-api.md'), 'p');
      await writeFile(join(clone, 'node_modules/x/docs/n.md'), 'n');
      await writeFile(join(clone, '.git/specs/g.md'), 'g');
      await writeFile(join(clone, 'specs/notes.txt'), 't');
      await symlink(join(base, 'outside/docs/leak.md'), join(clone, 'specs/evil.md'));
      await symlink(join(base, 'outside'), join(clone, 'specs/linkdir'));

      const found = await scanCloneDocs(clone, compileRoots([DEFAULT_ROOTS]));
      expect(found.map((f) => f.path)).toEqual([
        '.devdigest/specs/public-api.md',
        'docs/specs/c.md',
        'specs/a.md',
        'specs/b.md',
      ]);
      expect(found.find((f) => f.path === 'specs/a.md')!.size).toBe(2);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});
