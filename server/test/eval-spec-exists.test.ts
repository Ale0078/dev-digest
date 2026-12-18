import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Covers: SPEC-03 AC-84 (the spec the eval pipeline is built from is in the repo).

describe('SPEC-03 spec file', () => {
  it('exists at specs/SPEC-03-eval-pipeline.md (AC-84)', () => {
    // arrange
    const spec = path.resolve(__dirname, '../../specs/SPEC-03-eval-pipeline.md');
    // Expected: the spec file is present in the repository.
    expect(existsSync(spec)).toBe(true);
  });
});
