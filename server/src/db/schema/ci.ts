import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  doublePrecision,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { agents } from './agents';
import { repos } from './repos';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    /** Fixed at the first export; names the agent's folder, branch and workflow file. */
    slug: text('slug').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    prUrl: text('pr_url'),
    ciFailOn: text('ci_fail_on').notNull().default('critical'),
    triggers: jsonb('triggers').notNull().default(['opened', 'synchronize']),
    postAs: text('post_as').notNull().default('github_review'),
    manifestPath: text('manifest_path').notNull().default(''),
    /** Server-only snapshot `[{skill_id, version}]` of the skills exported with the bundle. */
    exportedSkills: jsonb('exported_skills').notNull().default([]),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: jsonb('last_error'),
  },
  (t) => ({
    agentRepoUq: uniqueIndex('ci_installations_agent_repo_uq').on(t.agentId, t.repoId),
    repoSlugUq: uniqueIndex('ci_installations_repo_slug_uq').on(t.repoId, t.slug),
    agentIdx: index('ci_installations_agent_idx').on(t.agentId),
  }),
);

export const ciRuns = pgTable('ci_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
    onDelete: 'set null',
  }),
  prNumber: integer('pr_number'),
  ranAt: timestamp('ran_at', { withTimezone: true }),
  status: text('status'),
  findingsCount: integer('findings_count'),
  costUsd: doublePrecision('cost_usd'),
  githubUrl: text('github_url'),
  source: text('source'),
});
