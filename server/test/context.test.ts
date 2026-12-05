import { describe, it, expect } from 'vitest';
import { getContext } from '../src/modules/_shared/context.js';
import { ConfigError } from '../src/platform/errors.js';

function containerWith(user: unknown, workspace: unknown) {
  return {
    auth: {
      currentUser: async () => user,
      currentWorkspace: async () => workspace,
    },
  } as never;
}

describe('getContext', () => {
  it('returns the workspace and user ids from the auth provider', async () => {
    const ctx = await getContext(containerWith({ id: 'u1' }, { id: 'w1' }), {} as never);
    expect(ctx).toEqual({ workspaceId: 'w1', userId: 'u1' });
  });

  it('throws ConfigError instead of scoping by an empty workspace id', async () => {
    await expect(getContext(containerWith({ id: 'u1' }, { id: '' }), {} as never)).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('throws ConfigError when the user is missing', async () => {
    await expect(getContext(containerWith(null, { id: 'w1' }), {} as never)).rejects.toBeInstanceOf(ConfigError);
  });
});
