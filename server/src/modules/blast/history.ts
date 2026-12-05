/** Pure shaping of GitHub "PRs touching these files" into the `PrHistory` contract. */
import type { PrHistory, PullTouchingFiles } from '@devdigest/shared';

export function toPrHistory(
  raw: readonly PullTouchingFiles[],
  currentNumber: number,
  max: number,
): PrHistory {
  const byNumber = new Map<number, PullTouchingFiles & { mergedAt: string }>();
  for (const p of raw) {
    if (p.mergedAt === null || p.number === currentNumber) continue;
    const prev = byNumber.get(p.number);
    if (prev) prev.files = [...new Set([...prev.files, ...p.files])];
    else byNumber.set(p.number, { ...p, mergedAt: p.mergedAt, files: [...new Set(p.files)] });
  }
  const history = [...byNumber.values()]
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt) || b.number - a.number)
    .slice(0, max)
    .map((p) => ({
      pr_number: p.number,
      title: p.title,
      merged_at: p.mergedAt,
      author: p.author,
      files_overlap: [...p.files].sort(),
      notes: '',
    }));
  return { history };
}
