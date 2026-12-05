import { describe, it, expect, vi } from 'vitest';
import type { GitHubClient } from '@devdigest/shared';
import { PriorPrsService } from '../src/modules/blast/service.js';
import { PRIOR_PRS_TTL_MS } from '../src/modules/blast/constants.js';
import { ConfigError, NotFoundError } from '../src/platform/errors.js';
import type { BlastStore } from '../src/modules/blast/types.js';

const store: BlastStore = {
  getPull: async (_w, id) => (id === 'p' ? { id: 'p', repoId: 'r', number: 5, headSha: 'h' } : null),
  listChangedFiles: async () => ['a.ts'],
  getRepo: async () => ({ owner: 'o', name: 'n' }),
};
const raw = [{ number: 2, title: 't', mergedAt: '2026-01-01T00:00:00Z', author: 'a', files: ['a.ts'] }];

describe('PriorPrsService', () => {
  it('ConfigError → github_not_configured', async () => {
    const svc = new PriorPrsService({
      store,
      github: async () => {
        throw new ConfigError('no token');
      },
      now: () => 0,
    });
    expect(await svc.get('w', 'p')).toEqual({ history: [], unavailable_reason: 'github_not_configured' });
  });

  it('other errors → github_error and a warn log without paths', async () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const svc = new PriorPrsService({
      store,
      github: async () => ({ listPullsTouchingFiles: async () => { throw Object.assign(new Error('x'), { status: 502 }); } }) as unknown as GitHubClient,
      now: () => 0,
    });
    expect(await svc.get('w', 'p', log)).toEqual({ history: [], unavailable_reason: 'github_error' });
    expect(log.warn).toHaveBeenCalledWith({ prId: 'p', code: 502 }, expect.any(String));
  });

  it('caches successes within the TTL (fake clock) and refetches after', async () => {
    let t = 0;
    const list = vi.fn(async () => raw);
    const svc = new PriorPrsService({
      store,
      github: async () => ({ listPullsTouchingFiles: list }) as unknown as GitHubClient,
      now: () => t,
    });
    const a = await svc.get('w', 'p');
    t = PRIOR_PRS_TTL_MS - 1;
    await svc.get('w', 'p');
    expect(list).toHaveBeenCalledTimes(1);
    expect(a.history.map((h) => h.pr_number)).toEqual([2]);
    t = PRIOR_PRS_TTL_MS + 1;
    await svc.get('w', 'p');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('unknown PR → NotFoundError', async () => {
    const svc = new PriorPrsService({ store, github: async () => ({}) as GitHubClient, now: () => 0 });
    await expect(svc.get('w', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});
