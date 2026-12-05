/**
 * Domain types: the minimal shapes mcp/ needs from the DevDigest API.
 * Plain TS (no zod, no I/O) so ports/application/domain stay inward of the
 * adapter; the zod schemas in the HTTP adapter prove the API responses parse into these.
 */
export type Severity = 'CRITICAL' | 'WARNING' | 'SUGGESTION';
export type FindingStatus = 'open' | 'accepted' | 'dismissed';

export interface Agent {
  id: string;
  name: string;
  description: string;
  provider: string;
  model: string;
  enabled: boolean;
}

export interface Repo {
  id: string;
  full_name: string;
}

export interface PrMeta {
  id: string | null;
  number: number;
}

export interface RunStart {
  runs: { run_id: string; agent_id: string; agent_name: string }[];
}

export interface RunSummary {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
  status: 'running' | 'done' | 'failed' | 'cancelled' | null;
  error: string | null;
}

export interface ActiveRun {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
}

export interface Finding {
  id: string;
  severity: Severity;
  category: string;
  title: string;
  file: string;
  start_line: number;
  end_line: number;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  accepted_at: string | null;
  dismissed_at: string | null;
}

export interface Review {
  id: string;
  agent_id: string | null;
  run_id: string | null;
  agent_name: string | null;
  kind: string;
  verdict: string | null;
  summary: string | null;
  score: number | null;
  created_at: string;
  findings: Finding[];
}

export interface Convention {
  id: string;
  rule: string;
  evidence_path: string;
  evidence_line_start: number | null;
  evidence_line_end: number | null;
  accepted: boolean;
}

export type BlastDegradedReason = 'flag_off' | 'index_failed' | 'index_partial' | 'repo_too_large' | 'no_data';

export interface BlastCaller {
  name: string;
  file: string;
  line: number;
  endpoints: string[];
  crons: string[];
}

export interface BlastDownstream {
  symbol: string;
  callers: BlastCaller[];
  endpoints_affected: string[];
  crons_affected: string[];
}

/** `GET /pulls/:id/blast`: the same map the DevDigest UI shows (fields mcp/ reads). */
export interface BlastMap {
  changed_symbols: { name: string; file: string; kind: string }[];
  downstream: BlastDownstream[];
  summary: string;
  stats: { symbols: number; callers: number; endpoints: number; crons: number };
  degraded: boolean;
  reason: BlastDegradedReason | null;
  indexed_sha: string | null;
}

/** Why an API call failed (mapped to a forward-leading message by `domain/messages.ts`). */
export type ApiFailure =
  | { kind: 'unreachable'; url: string }
  | { kind: 'forbidden_host'; url: string }
  | { kind: 'http'; status: number; code: string; message: string; retryAfter?: number }
  | { kind: 'bad_shape'; method: string; route: string; issue: string };

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
