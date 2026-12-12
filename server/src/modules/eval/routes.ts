import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  EvalAgentRuns,
  EvalCase,
  EvalCaseFromFinding,
  EvalCaseInput,
  EvalCaseList,
  EvalCaseUpdate,
  EvalDashboard,
  EvalRunRecord,
  EvalRunStart,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Eval pipeline (SPEC-03).
 *   GET    /agents/:id/eval-cases      → EvalCaseList
 *   POST   /agents/:id/eval-cases      → EvalCase (manual case, confirmed)
 *   POST   /findings/:id/eval-case     → EvalCase (from an accepted/dismissed finding)
 *   GET|PUT|DELETE /eval-cases/:id     → EvalCase | { ok }
 *   POST   /eval-cases/:id/confirm     → EvalCase
 *   POST   /agents/:id/eval-runs       → EvalRunStart (fire and forget; poll the run)
 *   GET    /agents/:id/eval-runs       → EvalAgentRuns (history + trend)
 *   GET    /eval-runs/:id              → EvalRunRecord (with per-case results)
 *   GET    /eval/dashboard             → EvalDashboard
 */
export default async function evalRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const c = app.container;

  app.get(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: EvalCaseList } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.list(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.createManual(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/findings/:id/eval-case',
    { schema: { params: IdParams, body: EvalCaseFromFinding, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.createFromFinding(workspaceId, req.params.id, req.body);
    },
  );

  app.get(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.get(workspaceId, req.params.id);
    },
  );

  app.put(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCaseUpdate, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.delete(workspaceId, req.params.id);
    },
  );

  app.post(
    '/eval-cases/:id/confirm',
    { schema: { params: IdParams, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.confirm(workspaceId, req.params.id);
    },
  );

  // Tight per-route limit: every call spends LLM tokens (one review per confirmed case).
  app.post(
    '/agents/:id/eval-runs',
    {
      schema: { params: IdParams, response: { 200: EvalRunStart } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.startRun(workspaceId, req.params.id);
    },
  );

  app.get(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, response: { 200: EvalAgentRuns } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.listRuns(workspaceId, req.params.id);
    },
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, response: { 200: EvalRunRecord } } },
    async (req) => {
      const { workspaceId } = await getContext(c, req);
      return c.evalService.getRun(workspaceId, req.params.id);
    },
  );

  app.get('/eval/dashboard', { schema: { response: { 200: EvalDashboard } } }, async (req) => {
    const { workspaceId } = await getContext(c, req);
    return c.evalService.dashboard(workspaceId);
  });
}
