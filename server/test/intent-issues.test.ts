import { describe, it, expect } from 'vitest';
import { IntentService } from '../src/modules/intent/service.js';
import type {
  IntentDeps,
  IntentGitHub,
  IntentPull,
  NewIntent,
  StoredIntent,
} from '../src/modules/intent/types.js';
import { classifyBodyLinks } from '../src/modules/intent/helpers.js';
import { ConfigError } from '../src/platform/errors.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';

const pull = (over: Partial<IntentPull> = {}): IntentPull => ({
  id: 'pr1',
  number: 5,
  title: 'Fix things',
  author: 'a',
  body: null,
  headSha: 'sha1',
  repo: { id: 'r1', owner: 'acme', name: 'app', clonePath: null },
  ...over,
});

interface GhOpts {
  closing?: { owner: string; name: string; number: number }[];
  closingThrows?: boolean;
  issue?: (n: number) => { title: string; body?: string | null } | Error;
}

function fakeGithub(o: GhOpts = {}): IntentGitHub & { fetched: number[] } {
  const fetched: number[] = [];
  return {
    fetched,
    async listClosingIssues() {
      if (o.closingThrows) throw new Error('boom');
      return o.closing ?? [];
    },
    async getIssue(_repo, n) {
      fetched.push(n);
      const r = o.issue?.(n) ?? { title: `Issue ${n}`, body: `body ${n}` };
      if (r instanceof Error) throw r;
      return { number: n, title: r.title, body: r.body ?? null, state: 'open' };
    },
  };
}

function service(p: IntentPull, gh: IntentGitHub | 'unconfigured') {
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: {
      IntentClassification: {
        summary: 's',
        in_scope: [],
        out_of_scope: [],
        risk_areas: [],
        confidence: 'high',
        missing_context: [],
      },
    },
  });
  let saved: NewIntent | undefined;
  const deps: IntentDeps = {
    store: {
      getPull: async () => p,
      get: async () => undefined,
      upsert: async (prId, i): Promise<StoredIntent> => {
        saved = i;
        return { ...i, prId, updatedAt: new Date() };
      },
    },
    loadDiff: async () => ({ files: [] }) as never,
    github: async () => {
      if (gh === 'unconfigured') throw new ConfigError('GITHUB_TOKEN is not configured');
      return gh;
    },
    readFile: async () => null,
    linkFetcher: { fetch: async () => ({ status: 'unavailable', reason: 'x' }) },
    linkFetchEnabled: false,
    resolveModel: async () => ({ provider: 'openai', llm, model: 'm' }),
    tokenizer: { count: (t) => t.length },
  };
  return { svc: new IntentService(deps), saved: () => saved };
}

describe('IntentService.detect sources (behaviour pinned before the linkedIssues extraction)', () => {
  it('keeps source order, link classification and issue caps', async () => {
    const body =
      'Fixes #7 and acme/other#9. See [spec](docs/spec.md) and https://github.com/acme/app/blob/main/docs/plan.md ' +
      'and https://example.com/x?token=1 and https://acme.atlassian.net/browse/ABC-1 and #8 #10';
    const gh = fakeGithub({ closing: [{ owner: 'acme', name: 'app', number: 99 }] });
    const { svc, saved } = service(pull({ body }), gh);
    await svc.detect('ws', 'pr1');
    const kinds = saved()!.sources.map((s) => `${s.kind}:${s.ref}:${s.status}`);
    expect(kinds).toEqual([
      'pr_title:#5:fetched',
      'pr_description:#5:fetched',
      'diff_headers:diff:unavailable',
      'linked_issue:acme/app#99:fetched',
      'linked_issue:acme/app#7:fetched',
      'linked_issue:acme/other#9:fetched',
      'repo_doc:docs/spec.md:unavailable',
      'repo_doc:docs/plan.md:unavailable',
      'external_link:https://example.com/x:skipped',
      'ticket:ABC-1:unavailable',
      'ticket:https://acme.atlassian.net/browse/ABC-1:unavailable',
    ]);
    expect(gh.fetched).toEqual([99, 7, 9]);
  });
});

describe('IntentService.linkedIssues', () => {
  it('puts closing refs before body refs, dedupes and caps at 3', async () => {
    const gh = fakeGithub({ closing: [{ owner: 'acme', name: 'app', number: 99 }] });
    const { svc } = service(pull({ title: 'T #7', body: 'also #7 #8 #10 and acme/app#99' }), gh);
    const out = await svc.linkedIssues('ws', 'pr1');
    expect(out.map((i) => i.ref)).toEqual(['acme/app#99', 'acme/app#7', 'acme/app#8']);
    expect(gh.fetched).toEqual([99, 7, 8]);
    expect(out[0]).toMatchObject({ status: 'fetched', title: 'Issue 99', reason: null });
  });

  it('cuts text to 3000 chars', async () => {
    const gh = fakeGithub({ issue: () => ({ title: 'big', body: 'x'.repeat(10_000) }) });
    const { svc } = service(pull({ body: '#1' }), gh);
    const [i] = await svc.linkedIssues('ws', 'pr1');
    expect(i!.text).toHaveLength(3000);
  });

  it('maps failures to reasons without throwing', async () => {
    const notFound = Object.assign(new Error('x'), { status: 404 });
    const gh = fakeGithub({ issue: (n) => (n === 1 ? notFound : { title: 't' }) });
    const { svc } = service(pull({ body: '#1 #2' }), gh);
    const out = await svc.linkedIssues('ws', 'pr1');
    expect(out[0]).toMatchObject({ status: 'unavailable', reason: 'not found or no access', text: '' });
    expect(out[1]!.status).toBe('fetched');
  });

  it('GitHub not configured → every ref unavailable', async () => {
    const { svc } = service(pull({ body: '#1' }), 'unconfigured');
    const out = await svc.linkedIssues('ws', 'pr1');
    expect(out).toEqual([
      { ref: 'acme/app#1', title: null, status: 'unavailable', reason: 'GitHub not configured', text: '' },
    ]);
  });

  it('returns [] when the PR references no issue', async () => {
    const { svc } = service(pull({ body: 'nothing' }), fakeGithub());
    expect(await svc.linkedIssues('ws', 'pr1')).toEqual([]);
  });
});

describe('classifyBodyLinks', () => {
  it('keeps the order of the old loop', () => {
    const r = classifyBodyLinks(
      '#3 [d](docs/a.md) https://github.com/acme/app/issues/4 https://github.com/acme/app/blob/main/docs/b.md https://x.io/p https://a.atlassian.net/browse/Z-1',
      { owner: 'acme', name: 'app' },
      'T',
    );
    expect(r.issueRefs.map((x) => x.number)).toEqual([3, 4]);
    expect(r.docPaths).toEqual(['docs/a.md', 'docs/b.md']);
    expect(r.externals).toEqual(['https://x.io/p']);
    expect(r.ticketLinks).toEqual(['https://a.atlassian.net/browse/Z-1']);
  });
});
