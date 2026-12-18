import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { EvalExpectation } from '@devdigest/shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { findings } from './reviews';

// ============================================================ Eval / Conformance / Compose

/**
 * A curated regression case owned by one agent (SPEC-03). `expected_output`
 * holds the expectations array; `input_meta` holds `{ pr_title, pr_body }`.
 * Only repository.ts maps these to the API contract.
 */
export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    name: text('name').notNull(),
    inputDiff: text('input_diff'),
    inputFiles: jsonb('input_files'),
    inputMeta: jsonb('input_meta').$type<{ pr_title: string; pr_body: string }>(),
    expectedOutput: jsonb('expected_output').$type<EvalExpectation[]>(),
    notes: text('notes'),
    status: text('status', { enum: ['draft', 'confirmed'] })
      .notNull()
      .default('draft'),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    agentIdx: index('eval_cases_agent_idx').on(t.agentId),
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq').on(t.sourceFindingId),
  }),
);

/**
 * One execution of an agent over a snapshot of its confirmed cases.
 * `ran_at` = start time; `citation_accuracy` = grounding pass rate.
 */
export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['running', 'done', 'partial', 'failed'] }).notNull(),
    ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    datasetVersion: integer('dataset_version').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    // Typed by the eval module (StoredConfigSnapshot / CaseSnapshot[]); the schema keeps them opaque.
    configSnapshot: jsonb('config_snapshot').notNull(),
    casesSnapshot: jsonb('cases_snapshot').notNull(),
    casesTotal: integer('cases_total').notNull().default(0),
    casesDone: integer('cases_done').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    citationAccuracy: doublePrecision('citation_accuracy'),
    invalidCitations: integer('invalid_citations'),
    unlabeledFindings: integer('unlabeled_findings'),
    casesPassed: integer('cases_passed'),
    casesScored: integer('cases_scored'),
    costUsd: doublePrecision('cost_usd'),
    error: text('error'),
  },
  (t) => ({
    agentRanIdx: index('eval_runs_agent_ran_idx').on(t.agentId, t.ranAt),
    oneRunningUq: uniqueIndex('eval_runs_one_running_uq')
      .on(t.agentId)
      .where(sql`status = 'running'`),
  }),
);

/** Per-case result of a run. `case_id` goes null when the case is later deleted. */
export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    caseId: uuid('case_id').references(() => evalCases.id, { onDelete: 'set null' }),
    caseName: text('case_name').notNull(),
    position: integer('position').notNull(),
    status: text('status', { enum: ['passed', 'failed', 'error'] }).notNull(),
    expectations: jsonb('expectations').notNull(),
    findings: jsonb('findings').notNull(),
    invalidCitations: jsonb('invalid_citations').notNull(),
    unlabeledFindings: integer('unlabeled_findings').notNull(),
    returnedFindings: integer('returned_findings').notNull(),
    costUsd: doublePrecision('cost_usd'),
    error: text('error'),
  },
  (t) => ({
    runIdx: index('eval_run_results_run_idx').on(t.runId),
  }),
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
