/**
 * renderNumberedDiff — pins the exact gutter format (the format is the contract): new-side numbers on
 * added and context lines, blank gutter on removed lines, per-file width, malformed input untouched.
 */
import { describe, it, expect } from 'vitest';
import { renderNumberedDiff } from '../src/review/numbered-diff.js';

const HEAD = 'diff --git a/src/a.ts b/src/a.ts\nindex 111..222 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n';

describe('renderNumberedDiff', () => {
  it('numbers context and added lines right-aligned to the width, headers unchanged', () => {
    const raw = `${HEAD}@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "x",\n   redisUrl: x,`;
    const out = renderNumberedDiff(raw);
    const expected = `${HEAD}@@ -10,3 +10,4 @@\n10    port: 3000,\n11 +  stripeKey: "x",\n12    redisUrl: x,`;
    // Expected: width 2 (largest new line is 13); every line outside the hunk body is untouched.
    expect(out).toBe(expected);
  });

  it('gives a removed line a blank gutter and does not advance the new-side number', () => {
    const raw = `${HEAD}@@ -10,3 +10,2 @@\n ctx\n-old\n+new`;
    const out = renderNumberedDiff(raw);
    const bodyLines = out.split('\n').slice(5);
    // Expected: the context line is 10, the removed line has a blank gutter, the added line is 11.
    expect(bodyLines).toEqual(['10  ctx', '   -old', '11 +new']);
  });

  it('leaves "\\ No newline" blank-gutter and a trailing empty line after the counts unchanged', () => {
    const raw = `${HEAD}@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n`;
    const out = renderNumberedDiff(raw);
    const bodyLines = out.split('\n').slice(5);
    // Expected: width 1; the first marker gets a blank gutter and uses up nothing, `+b` is line 1,
    // and the marker plus the empty string after the counts are used up stay unchanged.
    expect(bodyLines).toEqual(['  -a', '  \\ No newline at end of file', '1 +b', '\\ No newline at end of file', '']);
  });

  it('uses a separate gutter width for each file', () => {
    const raw =
      'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,2 @@\n x\n+y\n' +
      'diff --git a/b.ts b/b.ts\n--- a/b.ts\n+++ b/b.ts\n@@ -100,1 +100,2 @@\n x\n+y';
    const lines = renderNumberedDiff(raw).split('\n');
    // Expected: the first file uses width 1, the second width 3.
    expect([lines[4], lines[5], lines[10], lines[11]]).toEqual(['1  x', '2 +y', '100  x', '101 +y']);
  });

  it('returns malformed input unchanged and does not throw', () => {
    const garbage = '@@ garbage\n+not numbered\nplain text, no headers\n';
    const noHunk = `${HEAD}+added outside any hunk`;
    const run = () => [renderNumberedDiff(garbage), renderNumberedDiff(noHunk), renderNumberedDiff('')];
    // Expected: no input makes the renderer throw.
    expect(run).not.toThrow();
    const [a, b, c] = run();
    // Expected: text without a valid hunk header comes back byte-identical.
    expect([a, b, c]).toEqual([garbage, noHunk, '']);
  });
});
