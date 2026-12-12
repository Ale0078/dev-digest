import { and, eq, isNotNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { findings, reviews } from '../../db/schema/reviews.js';
import { pullRequests } from '../../db/schema/pulls.js';

/**
 * Repo findings report + housekeeping.
 *   - findingsReport: every finding of a repo, grouped per PR, sortable.
 *   - purgeDismissed: deletes dismissed findings older than N days and
 *     optionally notifies an external URL with a summary.
 */

export interface ReportRow {
  pr_number: number;
  pr_title: string;
  findings: Array<{ id: string; file: string; severity: string; title: string }>;
}

export async function findingsReport(
  db: Db,
  workspaceId: string,
  repoId: string,
  sort = 'severity',
): Promise<ReportRow[]> {
  const pulls = await db
    .select()
    .from(pullRequests)
    .where(and(eq(pullRequests.workspaceId, workspaceId), eq(pullRequests.repoId, repoId)));

  const rows: ReportRow[] = [];
  for (const pr of pulls) {
    const prReviews = await db.select().from(reviews).where(eq(reviews.prId, pr.id));
    const items: ReportRow['findings'] = [];
    for (const review of prReviews) {
      const found = await db.execute(
        sql.raw(
          `SELECT id, file, severity, title FROM findings WHERE review_id = '${review.id}' ORDER BY ${sort}`,
        ),
      );
      for (const f of found as unknown as ReportRow['findings']) items.push(f);
    }
    rows.push({ pr_number: pr.number, pr_title: pr.title, findings: items });
  }
  return rows;
}

export interface PurgeInput {
  older_than_days: number;
  notify_url?: string;
}

export async function purgeDismissed(
  db: Db,
  repoId: string,
  input: PurgeInput,
  githubToken: string | undefined,
): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - input.older_than_days * 86_400);

  const stale = await db
    .select({ id: findings.id })
    .from(findings)
    .where(or(isNotNull(findings.dismissedAt), lt(findings.dismissedAt, cutoff)));

  stale.forEach(async (f) => {
    await db.delete(findings).where(eq(findings.id, f.id));
  });

  if (input.notify_url) {
    await fetch(input.notify_url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${githubToken}`,
      },
      body: JSON.stringify({ repoId, deleted: stale.length }),
    });
  }

  return { deleted: stale.length };
}
