import { describe, it, expect } from 'vitest';
import {
  CiExportInput,
  CiPreviewInput,
  CiInstallation,
  CiRunListItem,
  CiErrorCode,
} from '@devdigest/shared';

// Covers: SPEC-04 AC-8 (default triggers), AC-13 (trigger enum), AC-22 (64 KB workflow limit).

describe('CiExportInput', () => {
  it('defaults to opened+synchronize triggers and github_review (AC-8)', () => {
    // act
    const parsed = CiExportInput.parse({ repo: 'acme/api' });
    // Expected: the two default chips are checked, reopened is not.
    expect(parsed.triggers).toEqual(['opened', 'synchronize']);
    // Expected: the recommended post mode is the default.
    expect(parsed.post_as).toBe('github_review');
  });

  it('rejects an empty trigger list and an unknown trigger (AC-9, AC-13)', () => {
    // Expected: at least one trigger is required.
    expect(CiExportInput.safeParse({ repo: 'a/b', triggers: [] }).success).toBe(false);
    // Expected: only opened/synchronize/reopened are valid.
    expect(CiExportInput.safeParse({ repo: 'a/b', triggers: ['closed'] }).success).toBe(false);
  });

  it('accepts a workflow of exactly 64 KB and rejects one byte more (AC-22)', () => {
    // arrange
    const atLimit = 'a'.repeat(65_536);
    const over = 'a'.repeat(65_537);
    // Expected: the boundary value is accepted.
    expect(CiExportInput.safeParse({ repo: 'a/b', workflow: atLimit }).success).toBe(true);
    // act
    const res = CiExportInput.safeParse({ repo: 'a/b', workflow: over });
    // Expected: one byte past the cap is rejected with the 64 KB message.
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0]!.message).toBe('workflow exceeds 64 KB');
  });

  it('counts workflow size in UTF-8 bytes, not characters (AC-22)', () => {
    // arrange: 3-byte characters; 21_846 of them is 65_538 bytes.
    const multibyte = '€'.repeat(21_846);
    // Expected: the byte length, not the string length, decides.
    expect(CiExportInput.safeParse({ repo: 'a/b', workflow: multibyte }).success).toBe(false);
  });

  it('ignores `base` and keeps it optional', () => {
    // Expected: no default branch name is injected by the contract.
    expect(CiExportInput.parse({ repo: 'a/b' }).base).toBeUndefined();
  });
});

describe('CiPreviewInput', () => {
  it('picks repo, triggers and post_as only', () => {
    // act
    const parsed = CiPreviewInput.parse({ repo: 'a/b', workflow: 'x', action: 'files' });
    // Expected: edited workflow text and action are not part of a preview request.
    expect(Object.keys(parsed).sort()).toEqual(['post_as', 'repo', 'triggers']);
  });
});

describe('CI response contracts', () => {
  it('CiInstallation requires the CI fields and allows null pr_url / last_error', () => {
    // arrange
    const base = {
      id: 'i',
      agent_id: 'a',
      repo: 'acme/api',
      slug: 'security-reviewer',
      target_type: 'gha',
      installed_at: '2026-01-01T00:00:00Z',
      pr_url: null,
      ci_fail_on: 'critical',
      triggers: ['opened'],
      post_as: 'none',
      last_synced_at: null,
      last_error: null,
    };
    // Expected: a zip-only installation (null pr_url) is valid.
    expect(CiInstallation.safeParse(base).success).toBe(true);
    // Expected: a missing gate value is rejected.
    expect(CiInstallation.safeParse({ ...base, ci_fail_on: undefined }).success).toBe(false);
    // Expected: the slug is required (AC-40).
    expect(CiInstallation.safeParse({ ...base, slug: undefined }).success).toBe(false);
  });

  it('CiRunListItem verdict is only request_changes, comment or null', () => {
    // arrange
    const item = {
      id: 'r',
      ran_at: '2026-01-01T00:00:00Z',
      repo: 'acme/api',
      pr_number: 5,
      pr_url: null,
      agent_id: null,
      agent_name: null,
      verdict: 'comment',
      findings_count: 0,
      cost_usd: null,
      duration_ms: null,
      status: 'done',
      error: null,
      actions_url: 'https://github.com/acme/api/actions/runs/1',
      github_run_id: 1,
      run_attempt: 1,
    };
    // Expected: a comment verdict is valid.
    expect(CiRunListItem.safeParse(item).success).toBe(true);
    // Expected: approve is never produced by CI ingest.
    expect(CiRunListItem.safeParse({ ...item, verdict: 'approve' }).success).toBe(false);
  });

  it('CiErrorCode lists the eight hand-off codes', () => {
    // Expected: the enum equals the plan's hand-off table.
    expect([...CiErrorCode.options].sort()).toEqual(
      [
        'ci_export_in_progress',
        'ci_provider_unsupported',
        'ci_runner_unavailable',
        'github_actions_forbidden',
        'github_error',
        'github_token_missing',
        'github_unavailable',
        'github_workflow_scope',
      ].sort(),
    );
  });
});
