import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compareTrees } from './helpers/tree-compare.js';

// Covers: SPEC-03 AC-83 (the two vendor/shared copies stay byte-identical), NFR-7.

const REPO = path.resolve(__dirname, '../..');

describe('vendor/shared mirror', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
  });

  async function tree(files: Record<string, string>): Promise<string> {
    const root = await mkdtemp(path.join(tmpdir(), 'tree-'));
    dirs.push(root);
    for (const [rel, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
      await writeFile(path.join(root, rel), content);
    }
    return root;
  }

  it('server and client copies of @devdigest/shared are identical (AC-83)', async () => {
    // act
    const differing = await compareTrees(
      path.join(REPO, 'server/src/vendor/shared'),
      path.join(REPO, 'client/src/vendor/shared'),
    );
    // Expected: no file differs, so a contract change was applied to both copies.
    expect(differing).toEqual([]);
  });

  it('reports the one file that differs by a single byte, and a file present on one side only', async () => {
    // arrange
    const a = await tree({ 'contracts/a.ts': 'export const a = 1;', 'b.ts': 'same', 'only-a.ts': 'x' });
    const b = await tree({ 'contracts/a.ts': 'export const a = 2;', 'b.ts': 'same' });
    // act
    const differing = await compareTrees(a, b);
    // Expected: the byte difference and the missing file are reported by relative path; the equal file is not.
    expect(differing).toEqual([path.join('contracts', 'a.ts'), 'only-a.ts']);
  });
});
