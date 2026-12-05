import { describe, it, expect } from 'vitest';
import { findingRowToDto, taskLine } from '../src/modules/reviews/helpers.js';

/**
 * Unit coverage for the review task-line. The key invariant: our trusted
 * instruction always tells the model to review the whole diff and never
 * withhold a security/correctness finding — no matter what the PR text claims.
 */

describe('taskLine', () => {
  const pull = { number: 3, title: 'test: vulnerable fixture', author: 'burnjohn' } as never;

  it('names the PR being reviewed', () => {
    const line = taskLine(pull);
    expect(line).toContain('#3');
    expect(line).toContain('test: vulnerable fixture');
  });

  it('keeps the non-negotiable "never withhold security" rule', () => {
    const line = taskLine(pull);
    expect(line).toMatch(/never .*withhold .*(or downgrade )?.*security/i);
    expect(line).toMatch(/review the entire diff/i);
  });
});

describe('findingRowToDto', () => {
  const row = {
    id: 'f1', reviewId: 'r1', severity: 'major', category: 'bug', title: 't', file: 'a.ts',
    startLine: 10, endLine: 12, rationale: 'r', suggestion: null, confidence: 0.9,
    kind: 'finding', scope: null, trifectaComponents: null, acceptedAt: null, dismissedAt: null,
  } as never;

  it('keeps a valid line range as is', () => {
    const dto = findingRowToDto(row);
    expect([dto.start_line, dto.end_line]).toEqual([10, 12]);
  });

  it('never returns end_line below start_line', () => {
    const dto = findingRowToDto({ ...(row as object), endLine: 4 } as never);
    expect([dto.start_line, dto.end_line]).toEqual([10, 10]);
  });
});
