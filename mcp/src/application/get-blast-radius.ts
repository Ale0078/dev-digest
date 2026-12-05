import { capBlast, toBlastOut, type BlastOut } from '../domain/blast.js';
import { apiFailureMessage } from '../domain/messages.js';
import { err, ok } from '../domain/types.js';
import { resolveTarget, type Deps, type UseCaseResult } from './deps.js';

export interface GetBlastRadiusInput {
  repo: string;
  pr: number;
  signal?: AbortSignal;
}

export async function getBlastRadius(d: Deps, i: GetBlastRadiusInput): Promise<UseCaseResult<BlastOut>> {
  const target = await resolveTarget(d, i.repo, i.pr, i.signal);
  if (!target.ok) return target;
  const blast = await d.port.getBlast(target.value.prId, i.signal ? { signal: i.signal } : {});
  if (!blast.ok) return err(apiFailureMessage(blast.error));
  return ok(capBlast(toBlastOut(blast.value, target.value.repoName, i.pr)));
}
