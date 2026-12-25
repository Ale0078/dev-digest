import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { RepoInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { z } from 'zod';
import { IdParams } from '../_shared/schemas.js';
import { RepoService } from './service.js';
import { findingsReport, purgeDismissed } from './report.js';

const ReportQuery = z.object({ sort: z.string().optional() });
const PurgeBody = z.object({
  older_than_days: z.number().int().min(0),
  notify_url: z.string().optional(),
});

/**
 * F1 — repos module. Transport layer only: parses requests, maps status
 * codes, and delegates all business logic to RepoService.
 *   POST   /repos              → add repo (parse URL, persist, enqueue real clone)
 *   GET    /repositories       → list repos (workspace-scoped)
 *   POST   /repos/:id/refresh  → re-fetch clone + bump last_polled_at
 *   DELETE /repos/:id          → remove repo
 *   GET    /repos/:id/findings-report   → findings of every PR of the repo
 *   POST   /repos/:id/purge-dismissed   → delete old dismissed findings
 *
 * The clone runs as a JobRunner job (kind 'clone') — real `git clone` via the
 * GitClient adapter into <cloneDir>/<owner>/<repo>.
 */
export default async function reposRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new RepoService(app.container);

  // Register the clone job handler once.
  service.registerCloneJobHandler();

  app.post('/repos', { schema: { body: RepoInput } }, async (req, reply) => {
    const { workspaceId, userId } = await getContext(app.container, req);
    const { repo, created } = await service.add(workspaceId, userId, req.body.url);
    reply.status(created ? 201 : 200);
    return repo;
  });

  app.get('/repositories', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.post('/repos/:id/refresh', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.refresh(workspaceId, req.params.id);
  });

  app.delete('/repos/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    await service.remove(workspaceId, req.params.id);
    return { ok: true };
  });

  app.get(
    '/repos/:id/findings-report',
    { schema: { params: IdParams, querystring: ReportQuery } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return findingsReport(app.container.db, workspaceId, req.params.id, req.query.sort);
    },
  );

  app.post(
    '/repos/:id/purge-dismissed',
    { schema: { params: IdParams, body: PurgeBody } },
    async (req) => {
      const token = await app.container.secrets.get('GITHUB_TOKEN');
      return purgeDismissed(app.container.db, req.params.id, req.body, token);
    },
  );
}
