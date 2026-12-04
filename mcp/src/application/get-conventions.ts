import { RESULT_CAP_CHARS } from '../domain/findings.js';
import { apiFailureMessage, noConventions } from '../domain/messages.js';
import { err, ok, type Convention } from '../domain/types.js';
import { resolveRepoByName, type Deps, type UseCaseResult } from './deps.js';

export interface GetConventionsInput {
  repo: string;
  include_pending: boolean;
  signal?: AbortSignal;
}

const line = (c: Convention): string => {
  const where =
    c.evidence_line_start !== null
      ? `${c.evidence_path}:${c.evidence_line_start}-${c.evidence_line_end ?? c.evidence_line_start}`
      : c.evidence_path;
  return `- ${c.accepted ? '' : '[pending] '}${c.rule} (${where})`;
};

/** Returns the text to show: accepted rules by default, capped (C13). Never runs extraction. */
export async function getConventions(d: Deps, i: GetConventionsInput): Promise<UseCaseResult<string>> {
  const repo = await resolveRepoByName(d, i.repo, i.signal);
  if (!repo.ok) return repo;
  const r = await d.port.listConventions(repo.value.id, { ...(i.signal ? { signal: i.signal } : {}) });
  if (!r.ok) return err(apiFailureMessage(r.error));

  const pending = r.value.filter((c) => !c.accepted).length;
  const shown = i.include_pending ? r.value : r.value.filter((c) => c.accepted);
  if (shown.length === 0) return ok(noConventions(repo.value.full_name, pending));

  const lines: string[] = [];
  let size = 0;
  for (const c of shown) {
    const l = line(c);
    if (size + l.length + 1 > RESULT_CAP_CHARS - 200) break;
    lines.push(l);
    size += l.length + 1;
  }
  const more =
    lines.length < shown.length
      ? [`Showing ${lines.length} of ${shown.length} conventions; the rest were cut to keep the result small.`]
      : [];
  return ok([...lines, ...more].join('\n'));
}
