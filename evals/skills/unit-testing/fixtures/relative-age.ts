export function formatAge(updatedAt: string): string {
  const diffMs = Date.now() - new Date(updatedAt).getTime();
  if (Number.isNaN(diffMs)) throw new Error(`invalid date: ${updatedAt}`);
  if (diffMs < 0) return 'in the future';
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function staleAfterDays(): number {
  const raw = process.env.DEVDIGEST_STALE_DAYS;
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : 14;
}

export function isStale(updatedAt: string): boolean {
  return Date.now() - new Date(updatedAt).getTime() > staleAfterDays() * 86_400_000;
}
