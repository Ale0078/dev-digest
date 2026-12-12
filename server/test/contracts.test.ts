import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  SmartDiffRole,
  Conformance,
  Onboarding,
  EvalRun,
  EvalExpectation,
  EvalExpectations,
  FindingRecord,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  ContextDocPath,
  ContextAttachmentsInput,
  BriefModelOutput,
  PrBrief,
  StoredPrBrief,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ summary: 'x', in_scope: ['a'], out_of_scope: ['b'], risk_areas: [] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23, endpoints: ['GET /x'], crons: [] }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
        stats: { symbols: 1, callers: 1, endpoints: 1, crons: 1 },
        degraded: false,
        reason: null,
        indexed_sha: 'abc',
        limits: { max_callers_per_symbol: 20, bfs_depth: 2 },
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiffRole has the five roles in display order and parses a tests group', () => {
    expect(SmartDiffRole.options).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const d = SmartDiff.parse({
      groups: [{ role: 'tests', files: [] }],
      split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('tests');
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    // Expected: a run record with config snapshot, progress and metrics parses.
    expect(() =>
      EvalRun.parse({
        id: 'r1',
        agent_id: 'a1',
        agent_name: 'Reviewer',
        status: 'done',
        started_at: '2026-01-01T00:00:00.000Z',
        finished_at: '2026-01-01T00:01:00.000Z',
        dataset_version: 3,
        prompt_version: 2,
        provider: 'openai',
        model: 'gpt-4.1',
        config: {
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'p',
          prompt_version: 2,
          strategy: 'single-pass',
          skills: [{ id: 's1', name: 'sk', version: 1 }],
        },
        cost_usd: 0.23,
        progress: { done: 8, total: 8 },
        metrics: {
          recall: 0.82,
          precision: 0.91,
          grounding_pass_rate: null,
          invalid_citations: 0,
          unlabeled_findings: 1,
          cases_passed: 7,
          cases_scored: 8,
          cases_total: 8,
        },
        error: null,
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.06, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });

  describe('project context paths', () => {
    it('accepts a relative .md path', () => {
      expect(ContextDocPath.safeParse('specs/a.md').success).toBe(true);
      expect(ContextDocPath.safeParse('.devdigest/specs/a.md').success).toBe(true);
    });

    it.each(['/etc/a.md', 'C:\\x\\a.md', '\\\\srv\\a.md', 'a/../b.md', 'a\\..\\b.md', 'a.txt', 'a'.repeat(499) + '.md'])(
      'rejects %s',
      (p) => {
        expect(ContextDocPath.safeParse(p).success).toBe(false);
      },
    );

    it('rejects more than 50 paths and duplicates', () => {
      const many = Array.from({ length: 51 }, (_, i) => `d/${i}.md`);
      expect(ContextAttachmentsInput.safeParse({ paths: many }).success).toBe(false);
      expect(ContextAttachmentsInput.safeParse({ paths: ['a.md', 'a.md'] }).success).toBe(false);
      expect(ContextAttachmentsInput.safeParse({ paths: ['a.md', 'b.md'] }).success).toBe(true);
    });
  });

  describe('PR brief', () => {
    const meta = {
      head_sha: 'abc',
      provider: 'openai',
      model: 'gpt-4.1',
      attempts: 1,
      tokens_in: 10,
      tokens_out: 5,
      cost_usd: null,
      generation_ms: 12,
      generated_at: '2026-12-05T00:00:00.000Z',
      inputs: [{ kind: 'pr_title', ref: 'title', status: 'used', reason: null, tokens: 4 }],
    };
    const base = {
      summary: 's',
      risks: { risks: [] },
      review_focus: [{ file: 'a.ts', line: 3, reason: 'r' }],
    };

    it('parses a new-shape brief without intent/blast/history', () => {
      expect(PrBrief.safeParse(base).success).toBe(true);
      expect(StoredPrBrief.safeParse({ ...base, ...meta }).success).toBe(true);
    });

    it('rejects the old shape as a stored brief', () => {
      const old = {
        intent: { summary: 's', in_scope: [], out_of_scope: [], risk_areas: [] },
        blast: { changed_symbols: [], downstream: [], summary: '' },
        risks: { risks: [] },
        history: { history: [] },
        ...meta,
      };
      expect(StoredPrBrief.safeParse(old).success).toBe(false);
    });

    it('rejects model output without summary', () => {
      expect(BriefModelOutput.safeParse({ risks: [], review_focus: [] }).success).toBe(false);
      expect(BriefModelOutput.safeParse({ summary: 's', risks: [], review_focus: [] }).success).toBe(true);
    });
  });
});

describe('Eval expectation contracts', () => {
  const base = { kind: 'must_find', file: 'a.ts', start_line: 3, end_line: 5 };

  it('EvalExpectation rejects start_line > end_line with the path end_line', () => {
    const r = EvalExpectation.safeParse({ ...base, start_line: 5, end_line: 3 });
    // Expected: parsing fails and the issue points at the end_line field.
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]!.path).toEqual(['end_line']);
  });

  it('EvalExpectation rejects an empty file and an unknown kind', () => {
    // Expected: an empty file name is rejected.
    expect(EvalExpectation.safeParse({ ...base, file: '' }).success).toBe(false);
    // Expected: a kind outside must_find / must_not_flag is rejected.
    expect(EvalExpectation.safeParse({ ...base, kind: 'maybe' }).success).toBe(false);
  });

  it('EvalExpectations rejects an empty list and accepts a valid one', () => {
    // Expected: at least one expectation is required.
    expect(EvalExpectations.safeParse([]).success).toBe(false);
    // Expected: a single valid expectation parses.
    expect(EvalExpectations.safeParse([base]).success).toBe(true);
  });

  it('FindingRecord parses with and without eval_case_id', () => {
    const rec = {
      severity: 'WARNING',
      category: 'bug',
      file: 'a.ts',
      id: 'f1',
      start_line: 3,
      end_line: 4,
      title: 't',
      rationale: 'r',
      confidence: 0.5,
      review_id: 'rv1',
      accepted_at: null,
      dismissed_at: null,
    };
    // Expected: an old response without eval_case_id still parses.
    expect(FindingRecord.safeParse(rec).success).toBe(true);
    // Expected: a response with eval_case_id parses.
    expect(FindingRecord.safeParse({ ...rec, eval_case_id: 'c1' }).success).toBe(true);
  });
});
