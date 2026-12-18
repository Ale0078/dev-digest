import { describe, it, expect } from 'vitest';
import type { LLMProvider, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { reviewPullRequest } from '../src/index.js';

/**
 * Engine-level test for reviewPullRequest (the core lifted out of the server's
 * runOneAgent). Uses the server's mock LLM + git so we exercise the real
 * assemble → completeStructured → reduce → grounding pipeline with no DB/SSE.
 */
describe('reviewPullRequest (engine)', () => {
  // One grounded finding (line 11 is in the MockGitClient diff) + one
  // hallucinated finding (line 999) the grounding gate must drop.
  const fixture = {
    verdict: 'request_changes',
    summary: 'secret key committed',
    score: 38,
    findings: [
      {
        id: 'f1',
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
        file: 'src/config.ts',
        start_line: 11,
        end_line: 11,
        rationale: 'sk_live in diff',
        confidence: 0.98,
        kind: 'finding',
      },
      {
        id: 'f-hallucinated',
        severity: 'WARNING',
        category: 'bug',
        title: 'phantom finding on a line not in the diff',
        file: 'src/config.ts',
        start_line: 999,
        end_line: 999,
        rationale: 'not real',
        confidence: 0.3,
        kind: 'finding',
      },
    ],
  };

  it('single-pass: assembles, grounds, drops the hallucinated finding', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();

    const events: string[] = [];
    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'gpt-4.1',
      diff,
      llm,
      task: 'Review PR #482',
      onEvent: (e) => events.push(e.msg),
    });

    expect(outcome.mode).toBe('single-pass');
    expect(outcome.grounding).toBe('1/2 passed');
    expect(outcome.review.findings).toHaveLength(1);
    expect(outcome.review.findings[0]!.start_line).toBe(11);
    expect(outcome.dropped).toHaveLength(1);
    // Score is derived from the SURVIVING findings, not the model's self-reported
    // 38: one CRITICAL remains after grounding ⇒ 100 − 35 = 65.
    expect(outcome.review.score).toBe(65);
    // progress is surfaced (server bridges this onto SSE; runner logs it)
    expect(events.some((m) => m.includes('Citation grounding'))).toBe(true);
  });

  it('score is deterministic from findings: a clean approve scores 100', async () => {
    // Model "approves" but reports a nonsense low score (the cheap-model bug).
    // The engine must ignore that and score the zero findings as a perfect 100.
    const clean = { verdict: 'approve', summary: 'looks good', score: 10, findings: [] };
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();

    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'deepseek/deepseek-v4-flash',
      diff,
      llm,
      task: 'Review PR #5',
    });

    expect(outcome.review.findings).toHaveLength(0);
    expect(outcome.review.score).toBe(100);
  });

  it('checkCancelled throwing aborts before the LLM call', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    await expect(
      reviewPullRequest({
        systemPrompt: 's',
        model: 'gpt-4.1',
        diff,
        llm,
        checkCancelled: () => {
          throw new Error('cancelled');
        },
      }),
    ).rejects.toThrow('cancelled');
  });

  it('forwards sessionId to every LLM call (OpenRouter session grouping)', async () => {
    const seen: (string | undefined)[] = [];
    const recorder: LLMProvider = {
      id: 'openrouter',
      async completeStructured<T>(req): Promise<StructuredResult<T>> {
        seen.push(req.sessionId);
        return {
          data: fixture as unknown as T,
          model: req.model,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          raw: '',
          attempts: 1,
        };
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('not used');
      },
      async embed() {
        return [];
      },
    };
    const diff = await new MockGitClient().diff();
    await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm: recorder, sessionId: 'sess-abc' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === 'sess-abc')).toBe(true);
  });

  it('single-pass: the model sees the numbered diff inside <untrusted>, grounding is unchanged', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'gpt-4.1', diff, llm });
    const req = llm.calls[0]!.req as { messages: { content: string }[] };
    const system = req.messages[0]!.content;
    const user = req.messages[1]!.content;
    const afterTag = user.slice(user.indexOf('<untrusted source="diff">'));
    // Expected: the rule is in the system message.
    expect(system).toContain('DIFF LINE NUMBERS');
    // Expected: the added line carries its new-side number 11 inside the untrusted diff block.
    expect(afterTag).toContain('11 +  stripeKey: "sk_live_xxx",');
    // Expected: the context line carries number 10.
    expect(afterTag).toContain('10    port: 3000,');
    // Expected: the trace holds exactly the user message that was sent.
    expect(outcome.assembly.user).toBe(user);
    // Expected: grounding still runs on the unnumbered diff, so the line-11 finding is kept.
    expect(outcome.grounding).toBe('1/2 passed');
  });

  it('map-reduce: each chunk carries only its own file, numbered; the trace holds both', async () => {
    const raw =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n keep\n+alpha\n' +
      'diff --git a/src/b.ts b/src/b.ts\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -5,1 +5,2 @@\n keep\n+beta';
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient({ diff: raw }).diff();
    const outcome = await reviewPullRequest({
      systemPrompt: 's',
      model: 'gpt-4.1',
      diff,
      llm,
      strategy: 'map-reduce',
    });
    const users = llm.calls.map((c) => (c.req as { messages: { content: string }[] }).messages[1]!.content);
    // Expected: one structured call per file.
    expect(users).toHaveLength(2);
    // Expected: the first call has only a.ts, with its gutter numbers.
    expect(users[0]).toContain('diff --git a/src/a.ts');
    expect(users[0]).toContain('2 +alpha');
    expect(users[0]).not.toContain('src/b.ts');
    // Expected: the second call has only b.ts, numbered from its own hunk start.
    expect(users[1]).toContain('6 +beta');
    expect(users[1]).not.toContain('src/a.ts');
    // Expected: the whole-diff trace assembly is numbered for both files.
    expect(outcome.assembly.user).toContain('2 +alpha');
    expect(outcome.assembly.user).toContain('6 +beta');
  });
});
