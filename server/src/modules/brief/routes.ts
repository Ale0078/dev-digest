import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrBriefRecord, PrBriefResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * PR brief.
 *   GET  /pulls/:id/brief → { brief: PrBriefRecord | null } (stale flag computed on read; no LLM call)
 *   POST /pulls/:id/brief → PrBriefRecord (one `risk_brief` model call; the only place a brief is generated)
 */
export default async function briefRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const c = app.container;

  app.get(
    '/pulls/:id/brief',
    { schema: { params: IdParams, response: { 200: PrBriefResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.briefService.get(workspaceId, req.params.id);
    },
  );

  // Tight per-route limit: each call spends LLM tokens.
  app.post(
    '/pulls/:id/brief',
    {
      schema: { params: IdParams, response: { 200: PrBriefRecord } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.briefService.generate(workspaceId, req.params.id, req.log);
    },
  );
}
