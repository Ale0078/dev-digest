import type { FastifyRequest } from 'fastify';
import type { Container } from '../../platform/container.js';
import { ConfigError } from '../../platform/errors.js';

export interface RequestContext {
  workspaceId: string;
  userId: string;
}

/**
 * Resolve the tenancy context for a request via the AuthProvider. In MVP
 * (LocalNoAuthProvider) this always returns the default workspace + system user.
 * Every module uses this so workspace scoping is never forgotten.
 */
export async function getContext(
  container: Container,
  req: FastifyRequest,
): Promise<RequestContext> {
  const [user, workspace] = await Promise.all([
    container.auth.currentUser(req),
    container.auth.currentWorkspace(req),
  ]);
  // Fail loudly rather than scope queries by an empty workspace/user id.
  if (!workspace?.id || !user?.id) {
    throw new ConfigError('Auth provider returned no workspace or user for this request');
  }
  return { workspaceId: workspace.id, userId: user.id };
}
