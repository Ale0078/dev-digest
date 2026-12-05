import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius, PriorPrsResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Blast radius.
 *   GET /pulls/:id/blast      → symbols → callers → endpoints/crons (precomputed index, no LLM)
 *   GET /pulls/:id/prior-prs  → merged PRs that touched the same files (GitHub GraphQL, cached)
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const c = app.container;

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastRadius } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.blastService.get(workspaceId, req.params.id, req.log);
    },
  );

  app.get(
    '/pulls/:id/prior-prs',
    {
      schema: { params: IdParams, response: { 200: PriorPrsResponse } },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.priorPrsService.get(workspaceId, req.params.id, req.log);
    },
  );
}
