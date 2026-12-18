import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  AgentCiOverview,
  CiExport,
  CiExportInput,
  CiPreview,
  CiPreviewInput,
  CiRefreshResult,
  CiRunListPage,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ZIP_FILENAME } from './constants.js';

const PageQuery = z.object({ page: z.coerce.number().int().min(1).default(1) });

/**
 * Export to CI (SPEC-04).
 *   POST /agents/:id/ci/preview     → CiPreview (the bundle files, nothing written)
 *   POST /agents/:id/export-ci      → CiExport (commit to devdigest/ci-<slug> + PR; `open_pr` only)
 *   POST /agents/:id/export-ci/zip  → application/zip (same body)
 *   GET  /agents/:id/ci             → AgentCiOverview (installations + run history)
 *   GET  /ci/runs                   → CiRunListPage (all CI runs of the workspace)
 *   POST /ci/refresh                → CiRefreshResult (pull results from the Actions API)
 * There is no route that accepts CI results from outside: they are only pulled (NFR-2).
 */
export default async function ciRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const c = app.container;

  app.post(
    '/agents/:id/ci/preview',
    { schema: { params: IdParams, body: CiPreviewInput, response: { 200: CiPreview } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.ciExportService.preview(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: CiExportInput, response: { 200: CiExport } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.ciExportService.export(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/export-ci/zip',
    { schema: { params: IdParams, body: CiExportInput } },
    async (req, reply) => {
      const { workspaceId } = await getContext(c, req);
      const zip = await c.ciExportService.exportZip(workspaceId, req.params.id, req.body);
      reply.type('application/zip');
      reply.header('content-disposition', `attachment; filename="${ZIP_FILENAME}"`);
      return Buffer.from(zip);
    },
  );

  app.get(
    '/agents/:id/ci',
    { schema: { params: IdParams, querystring: PageQuery, response: { 200: AgentCiOverview } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.ciSyncService.overview(workspaceId, req.params.id, req.query.page);
    },
  );

  app.get(
    '/ci/runs',
    { schema: { querystring: PageQuery, response: { 200: CiRunListPage } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.ciSyncService.listRuns(workspaceId, req.query.page);
    },
  );

  app.post('/ci/refresh', { schema: { response: { 200: CiRefreshResult } } }, async (req) => {
    const { workspaceId } = await getContext(c, req);
    return c.ciSyncService.refresh(workspaceId);
  });
}
