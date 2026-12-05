import { pgTable, uuid, text, integer, primaryKey, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { agents } from './agents';
import { skills } from './skills';

// ============================================================ Project Context (M5)
// Repo-relative Markdown paths attached to an agent / skill, in saved order. Paths are
// plain text (not FKs): files live per clone, so a path may stop existing at any time.

export const agentContextDocs = pgTable(
  'agent_context_docs',
  {
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    order: integer('order').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.agentId, t.path] }),
    pathLen: check('agent_context_docs_path_len', sql`length(${t.path}) <= 500`),
  }),
);

export const skillContextDocs = pgTable(
  'skill_context_docs',
  {
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    order: integer('order').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.skillId, t.path] }),
    pathLen: check('skill_context_docs_path_len', sql`length(${t.path}) <= 500`),
  }),
);
