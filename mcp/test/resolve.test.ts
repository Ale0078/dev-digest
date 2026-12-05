import { describe, expect, it } from 'vitest';
import { resolveAgent, resolvePr, resolveRepo } from '../src/domain/resolve.js';
import { AGENTS } from './helpers/fake-port.js';

const repos = [{ id: 'r1', full_name: 'acme/payments-api' }, { id: 'r2', full_name: 'acme/web' }];

describe('resolveRepo', () => {
  it('matches case-insensitively', () => {
    expect(resolveRepo(repos, 'ACME/Payments-API')).toEqual({ ok: true, value: repos[0] });
  });
  it('unknown repo -> E2 listing what is available', () => {
    expect(resolveRepo(repos, 'x/y')).toEqual({
      ok: false,
      error: "repo 'x/y' is not added to DevDigest (available: acme/payments-api, acme/web). Add it in the DevDigest UI (Add repository), then retry.",
    });
    expect(resolveRepo([], 'x/y')).toMatchObject({ ok: false, error: expect.stringContaining('(available: none)') });
  });
});

describe('resolveAgent', () => {
  it('finds by id, then by case-insensitive name', () => {
    expect(resolveAgent(AGENTS, 'a2')).toMatchObject({ ok: true, value: { id: 'a2' } });
    expect(resolveAgent(AGENTS, 'general reviewer')).toMatchObject({ ok: true, value: { id: 'a1' } });
  });
  it('duplicate name -> E6 with both ids', () => {
    expect(resolveAgent(AGENTS, 'DUP')).toEqual({
      ok: false,
      error: "agent name 'DUP' matches 2 agents (d1, d2); pass the agent id from list_agents.",
    });
  });
  it('an id wins over a name collision', () => {
    expect(resolveAgent(AGENTS, 'd2')).toMatchObject({ ok: true, value: { id: 'd2' } });
  });
  it('unknown -> E5 with names', () => {
    expect(resolveAgent(AGENTS, 'nope')).toEqual({
      ok: false,
      error: "agent 'nope' not found; call list_agents (available: General Reviewer, Security Reviewer, Dup, dup).",
    });
  });
});

describe('resolvePr', () => {
  const pulls = [{ id: 'p1', number: 482 }, { id: null, number: 5 }];
  it('finds a PR by number', () => {
    expect(resolvePr(pulls, 'acme/payments-api', 482)).toEqual({ ok: true, value: { id: 'p1', number: 482 } });
  });
  it('missing PR (or one without an id) -> E3 with at most 10 imported numbers', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `p${i}`, number: i + 1 }));
    const r = resolvePr(many, 'acme/payments-api', 999);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) {
      expect(r.error).toBe(
        'PR #999 is not imported for acme/payments-api (imported: #1, #2, #3, #4, #5, #6, #7, #8, #9, #10). DevDigest imports open and recently updated PRs from GitHub; set a GitHub token in Settings and open the repo in the UI to sync, then retry.',
      );
    }
    expect(resolvePr(pulls, 'r', 5).ok).toBe(false);
  });
});
