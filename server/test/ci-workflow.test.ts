import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { generateWorkflow } from '../src/modules/ci/workflow.js';

/** Parse the generated YAML so assertions check fields, not text. */
function wf(over: Partial<Parameters<typeof generateWorkflow>[0]> = {}) {
  const text = generateWorkflow({
    slug: 'agent-a',
    agentName: 'Agent A',
    triggers: ['opened', 'synchronize'],
    postAs: 'github_review',
    ...over,
  });
  return { text, doc: parse(text) as Record<string, any> };
}

describe('generateWorkflow', () => {
  it('AC-13: uses exactly the chosen trigger types and the chosen post mode', () => {
    const { doc } = wf({ triggers: ['opened', 'reopened'], postAs: 'pr_comment' });
    // Expected: the pull_request types are the chosen two, in order.
    expect(doc.on.pull_request.types).toEqual(['opened', 'reopened']);
    const run = doc.jobs.review.steps.find((s: any) => s.run);
    // Expected: the runner receives the post mode through DEVDIGEST_POST_AS.
    expect(run.env.DEVDIGEST_POST_AS).toBe('pr_comment');
  });

  it('AC-13: a repeated trigger is listed once', () => {
    const { doc } = wf({ triggers: ['opened', 'opened'] });
    // Expected: duplicates collapse.
    expect(doc.on.pull_request.types).toEqual(['opened']);
  });

  it('AC-23: runs the bundled runner with node and every `uses` is an actions/* action', () => {
    const { doc } = wf();
    const steps = doc.jobs.review.steps as any[];
    // Expected: one step runs the committed runner directly.
    expect(steps.find((s) => s.run)?.run).toBe('node .devdigest/runner/index.js');
    const uses = steps.filter((s) => s.uses).map((s) => s.uses as string);
    // Expected: no action outside GitHub's own organization.
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.every((u) => u.startsWith('actions/'))).toBe(true);
  });

  it('AC-24: passes only the OpenRouter repo secret and the Actions-provided GITHUB_TOKEN', () => {
    const { text, doc } = wf();
    const run = doc.jobs.review.steps.find((s: any) => s.run);
    // Expected: the two secrets, wired to the right sources.
    expect(run.env.OPENROUTER_API_KEY).toBe('${{ secrets.OPENROUTER_API_KEY }}');
    expect(run.env.GITHUB_TOKEN).toBe('${{ secrets.GITHUB_TOKEN }}');
    // Expected: no other secret is referenced anywhere in the file.
    const refs = [...text.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]);
    expect(new Set(refs)).toEqual(new Set(['OPENROUTER_API_KEY', 'GITHUB_TOKEN']));
  });

  it('AC-25: token permissions are exactly contents read, pull-requests write, issues write', () => {
    const { doc } = wf();
    // Expected: least privilege, nothing more.
    expect(doc.permissions).toEqual({ contents: 'read', 'pull-requests': 'write', issues: 'write' });
  });

  it('AC-26: the review job is skipped for fork PRs', () => {
    const { doc } = wf();
    // Expected: head repo must equal the base repository.
    expect(doc.jobs.review.if).toContain('github.event.pull_request.head.repo.full_name == github.repository');
  });

  it('AC-27: the review job is skipped for draft PRs', () => {
    const { doc } = wf();
    // Expected: the same guard also requires a non-draft PR.
    expect(doc.jobs.review.if).toContain('github.event.pull_request.draft == false');
  });

  it('AC-28: a newer run for the same agent and PR cancels the in-progress one; agents differ', () => {
    const { doc } = wf();
    // Expected: concurrency is keyed by slug and PR number and cancels in progress.
    expect(doc.concurrency).toEqual({
      group: 'devdigest-agent-a-${{ github.event.pull_request.number }}',
      'cancel-in-progress': true,
    });
    // Expected: another agent never shares the group.
    expect(wf({ slug: 'agent-b' }).doc.concurrency.group).not.toBe(doc.concurrency.group);
  });

  it('AC-86: the runner step points DEVDIGEST_DIR at the agent folder and runs the shared runner', () => {
    const { doc } = wf();
    const run = doc.jobs.review.steps.find((s: any) => s.run);
    // Expected: per-agent directory, shared runner command.
    expect(run.env.DEVDIGEST_DIR).toBe('.devdigest/agent-a');
    expect(run.run).toBe('node .devdigest/runner/index.js');
  });

  it('AC-87: the job is named after the agent', () => {
    // Expected: the check shows which agent ran.
    expect(wf().doc.jobs.review.name).toBe('DevDigest: Agent A');
  });

  it('AC-29: pins ubuntu-24.04 and Node 22', () => {
    const { doc } = wf();
    // Expected: a pinned image, not ubuntu-latest.
    expect(doc.jobs.review['runs-on']).toBe('ubuntu-24.04');
    const node = doc.jobs.review.steps.find((s: any) => s.uses === 'actions/setup-node@v4');
    // Expected: Node major version 22.
    expect(node.with['node-version']).toBe(22);
  });

  it('AC-30: uploads the result file also when the review step exits non-zero', () => {
    const { doc } = wf();
    const up = doc.jobs.review.steps.find((s: any) => s.uses === 'actions/upload-artifact@v4');
    // Expected: `if: always()` and the named artifact; a missing file is not an error.
    expect(up.if).toBe('always()');
    expect(up.with).toEqual({
      name: 'devdigest-result',
      path: 'devdigest-result.json',
      'if-no-files-found': 'ignore',
    });
  });
});
