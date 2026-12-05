import type {
  MemoryPulled,
  PromptAssembly,
  RunLogLine,
  RunStats,
  RunTrace,
  ToolCall,
} from '@devdigest/shared';
import { RunTrace as RunTraceSchema } from '@devdigest/shared';

/**
 * A5 — shared run-trace builder. A2's single-agent reviewer and A5's
 * multi-agent / built-in-detector runs all assemble the SAME single-document
 * RunTrace through this helper, so the enriched shape (full stats +
 * prompt_assembly + tool_calls + memory_pulled + specs_read + raw_output +
 * full log) is consistent and Zod-validated before it is persisted as ONE
 * document in `run_traces`.
 */
export interface BuildTraceInput {
  config: {
    agent: string;
    version?: string | null;
    provider?: string | null;
    model: string;
    pr?: number | null;
    source?: 'local' | 'ci';
    /** M2 — skills injected into the prompt, in order; null when none. */
    skills?: { id: string; name: string; version: number }[] | null;
    /** M3 — intent used by the run; null when none. */
    intent?: NonNullable<RunTrace['config']['intent']> | null;
  };
  stats: RunStats;
  promptAssembly: PromptAssembly;
  toolCalls: ToolCall[];
  rawOutput: string;
  memoryPulled: MemoryPulled[];
  specsRead: string[];
  /** M5 — tokens per injected project-context document; null when none. */
  specsTokens?: RunTrace['specs_tokens'];
  /** M5 — attached documents not injected, with reason; null when none. */
  specsSkipped?: RunTrace['specs_skipped'];
  log: RunLogLine[];
}

export function buildRunTrace(input: BuildTraceInput): RunTrace {
  const trace: RunTrace = {
    config: {
      agent: input.config.agent,
      version: input.config.version ?? null,
      provider: input.config.provider ?? null,
      model: input.config.model,
      pr: input.config.pr ?? null,
      source: input.config.source ?? 'local',
      skills: input.config.skills ?? null,
      intent: input.config.intent ?? null,
    },
    stats: input.stats,
    prompt_assembly: {
      ...input.promptAssembly,
      skills_tokens: input.promptAssembly.skills_tokens ?? null,
      intent: input.promptAssembly.intent ?? null,
      intent_tokens: input.promptAssembly.intent_tokens ?? null,
      specs_tokens: input.promptAssembly.specs_tokens ?? null,
    },
    tool_calls: input.toolCalls,
    raw_output: input.rawOutput,
    memory_pulled: input.memoryPulled,
    specs_read: input.specsRead,
    specs_tokens: input.specsTokens ?? null,
    specs_skipped: input.specsSkipped ?? null,
    log: input.log,
  };
  // Validate so a malformed trace fails loudly at write-time, not read-time.
  return RunTraceSchema.parse(trace);
}

/** An empty prompt-assembly for detectors that don't call an LLM. */
export function emptyPromptAssembly(system: string, user: string): PromptAssembly {
  return {
    system,
    skills: null,
    skills_tokens: null,
    intent: null,
    intent_tokens: null,
    memory: null,
    specs: null,
    specs_tokens: null,
    user,
  };
}
