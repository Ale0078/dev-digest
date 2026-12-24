import { unzipSync, strFromU8 } from 'fflate';
import { CiResultArtifact } from '@devdigest/shared';
import {
  ARTIFACT_MAX_BYTES,
  ARTIFACT_MAX_COST_USD,
  ARTIFACT_MAX_COUNT,
  ARTIFACT_MAX_DURATION_MS,
  RESULT_FILE,
} from './constants.js';

/** The numbers the studio keeps from a result artifact. Strings (e.g. `agent`) are never stored. */
export interface ParsedArtifact {
  findings_count: number;
  critical: number;
  warning: number;
  suggestion: number;
  cost_usd: number | null;
  duration_ms: number | null;
}

export type ArtifactParse = { ok: true; artifact: ParsedArtifact } | { ok: false };

const INVALID: ArtifactParse = { ok: false };

function inRange(n: number, max: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= max;
}

/**
 * Parse the zip the Actions API returns for the `devdigest-result` artifact.
 * The zip is untrusted (NFR-3): the entry list and sizes are checked through
 * fflate's `filter` BEFORE anything is inflated, then the JSON is validated with
 * `CiResultArtifact` and range-checked. Any failure is `{ ok: false }`.
 */
export function parseResultArtifact(zipBytes: Uint8Array): ArtifactParse {
  if (zipBytes.byteLength > ARTIFACT_MAX_BYTES) return INVALID;

  let entries: Record<string, Uint8Array>;
  try {
    let seen = 0;
    entries = unzipSync(zipBytes, {
      filter: (file) => {
        seen += 1;
        return seen === 1 && file.name === RESULT_FILE && file.originalSize <= ARTIFACT_MAX_BYTES;
      },
    });
    // Anything other than exactly one entry named `devdigest-result.json` is invalid.
    if (seen !== 1) return INVALID;
  } catch {
    return INVALID;
  }

  const raw = entries[RESULT_FILE];
  if (!raw || raw.byteLength > ARTIFACT_MAX_BYTES) return INVALID;

  let json: unknown;
  try {
    json = JSON.parse(strFromU8(raw));
  } catch {
    return INVALID;
  }

  const parsed = CiResultArtifact.safeParse(json);
  if (!parsed.success) return INVALID;
  const a = parsed.data;

  const critical = a.critical ?? 0;
  const warning = a.warning ?? 0;
  const suggestion = a.suggestion ?? 0;
  const cost = a.cost_usd;
  const duration = a.duration_ms ?? null;
  const ok =
    inRange(a.findings_count, ARTIFACT_MAX_COUNT) &&
    inRange(critical, ARTIFACT_MAX_COUNT) &&
    inRange(warning, ARTIFACT_MAX_COUNT) &&
    inRange(suggestion, ARTIFACT_MAX_COUNT) &&
    (cost === null || inRange(cost, ARTIFACT_MAX_COST_USD)) &&
    (duration === null || inRange(duration, ARTIFACT_MAX_DURATION_MS));
  if (!ok) return INVALID;

  return {
    ok: true,
    artifact: {
      findings_count: a.findings_count,
      critical,
      warning,
      suggestion,
      cost_usd: cost,
      duration_ms: duration,
    },
  };
}
