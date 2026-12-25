/* multi-run.ts — pure helpers for the multi-agent review feature (SPEC-04):
   remembered agent set, preselection, fan-out totals and route hrefs.
   No React, no fetch; storage goes through the two small functions only. */

export const LAST_AGENT_SET_KEY = "devdigest.multiRun.lastAgentIds";

/** Last launched agent set. localStorage is untrusted: any invalid shape → null. SSR-safe. */
export function readLastAgentSet(): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_AGENT_SET_KEY);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) return null;
    return parsed as string[];
  } catch {
    return null;
  }
}

export function saveLastAgentSet(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_AGENT_SET_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable (private mode / quota) — the selection is just not remembered */
  }
}

/** The stored set limited to still-enabled agents; falls back to all enabled agents. */
export function preselectAgentIds(enabledIds: string[], stored: string[] | null): string[] {
  if (stored == null) return enabledIds;
  const enabled = new Set(enabledIds);
  const kept = stored.filter((id) => enabled.has(id));
  return kept.length > 0 ? kept : enabledIds;
}

/** Parallel fan-out total: slowest known duration, sum of known costs (null when none is known). */
export function fanOutTotal(items: { duration_ms: number | null; cost_usd: number | null }[]): {
  durationMs: number | null;
  costUsd: number | null;
} {
  let durationMs: number | null = null;
  let costUsd: number | null = null;
  for (const it of items) {
    if (it.duration_ms != null) durationMs = Math.max(durationMs ?? 0, it.duration_ms);
    if (it.cost_usd != null) costUsd = (costUsd ?? 0) + it.cost_usd;
  }
  return { durationMs, costUsd };
}

export const multiRunHref = (id: string) => `/multi-agent/${id}`;

export function configureRunHref(prId?: string | null, repoId?: string | null): string {
  const q = new URLSearchParams();
  if (prId) q.set("pr", prId);
  if (repoId) q.set("repo", repoId);
  const qs = q.toString();
  return qs ? `/multi-agent/new?${qs}` : "/multi-agent/new";
}
