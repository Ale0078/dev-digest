import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ContextAttachmentsInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Project Context (M5).
 *   GET /repos/:id/context              → ContextFileList (409 REPO_NOT_CLONED without a clone)
 *   GET /repos/:id/context/file?path=   → ContextFileText (404 when the path is not in the list)
 *   GET /agents/:id/context             → AgentContext (own + inherited paths)
 *   PUT /agents/:id/context             → replace own paths (does not version the agent)
 *   GET /skills/:id/context             → SkillContext
 *   PUT /skills/:id/context             → replace the skill's paths (does not version the skill)
 */

// Loose on purpose: an unlisted / traversal / non-.md path is a 404 (AC-11), not a 422.
const FileQuery = z.object({ path: z.string().min(1).max(500) });

export default async function projectContextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const c = app.container;
  const service = c.projectContextService;

  app.get('/repos/:id/context', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(c, req);
    return service.list(workspaceId, req.params.id);
  });

  app.get(
    '/repos/:id/context/file',
    { schema: { params: IdParams, querystring: FileQuery } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return service.file(workspaceId, req.params.id, req.query.path);
    },
  );

  app.get('/agents/:id/context', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(c, req);
    return service.getAgent(workspaceId, req.params.id);
  });

  app.put(
    '/agents/:id/context',
    { schema: { params: IdParams, body: ContextAttachmentsInput } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return service.putAgent(workspaceId, req.params.id, req.body.paths);
    },
  );

  app.get('/skills/:id/context', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(c, req);
    return service.getSkill(workspaceId, req.params.id);
  });

  app.put(
    '/skills/:id/context',
    { schema: { params: IdParams, body: ContextAttachmentsInput } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return service.putSkill(workspaceId, req.params.id, req.body.paths);
    },
  );
}
