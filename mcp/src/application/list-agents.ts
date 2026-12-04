import { apiFailureMessage } from '../domain/messages.js';
import { err, ok, type Agent } from '../domain/types.js';
import type { Deps, UseCaseResult } from './deps.js';

/** Agents without their prompts (the domain `Agent` type has no `system_prompt`). */
export async function listAgents(d: Deps, o: { signal?: AbortSignal } = {}): Promise<UseCaseResult<Agent[]>> {
  const r = await d.port.listAgents({ ...(o.signal ? { signal: o.signal } : {}) });
  return r.ok ? ok(r.value) : err(apiFailureMessage(r.error));
}
