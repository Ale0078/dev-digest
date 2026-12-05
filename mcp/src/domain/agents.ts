import { RESULT_CAP_CHARS, cut } from './findings.js';
import type { Agent } from './types.js';

/** `name · id · provider/model · enabled|disabled — description(<=120)`; never the prompt. */
export const formatAgentLine = (a: Agent): string =>
  `${a.name} · ${a.id} · ${a.provider}/${a.model} · ${a.enabled ? 'enabled' : 'disabled'} — ${cut(a.description, 120)}`;

/** One line per agent, capped at the result size limit (C13) with a "Showing n of m agents" notice. */
export function formatAgentsText(agents: readonly Agent[], cap: number = RESULT_CAP_CHARS): string {
  const lines: string[] = [];
  let size = 0;
  for (const a of agents) {
    const l = formatAgentLine(a);
    if (size + l.length + 1 > cap - 200) break;
    lines.push(l);
    size += l.length + 1;
  }
  if (lines.length < agents.length) {
    lines.push(`Showing ${lines.length} of ${agents.length} agents; the rest were cut to keep the result small.`);
  }
  return lines.join('\n');
}
