import type { ContainedTextResult } from '../../platform/contained-read.js';
import type { ScannedDoc } from '../../adapters/clone-docs/index.js';

/**
 * Ports for the project-context module. `ProjectContextService` depends on these
 * interfaces only; `repository.ts` implements `ContextStore` with Drizzle and the
 * `Container` getter wires the rest.
 */

/** The bits of a repo the module needs. */
export interface RepoRef {
  id: string;
  clonePath: string | null;
}

export interface ContextStore {
  /** The repo if it belongs to the workspace (tenancy guard). */
  getRepo(workspaceId: string, repoId: string): Promise<RepoRef | undefined>;
  agentExists(workspaceId: string, agentId: string): Promise<boolean>;
  /** Ids of the workspace's enabled agents, oldest first (`created_at`, then `id`). */
  enabledAgentIds(workspaceId: string): Promise<string[]>;
  skillExists(workspaceId: string, skillId: string): Promise<boolean>;
  /** Saved attachments in saved order. */
  getAgentPaths(agentId: string): Promise<string[]>;
  getSkillPaths(skillId: string): Promise<string[]>;
  /** Replace the whole set atomically (delete + insert, `order` = array index). */
  setAgentPaths(agentId: string, paths: string[]): Promise<void>;
  setSkillPaths(skillId: string, paths: string[]): Promise<void>;
  /** Attachments of several skills, each in saved order. Skills without any are absent. */
  skillPaths(skillIds: string[]): Promise<Map<string, string[]>>;
  /**
   * Per path, how many agents of the workspace receive it: attached directly, or through a
   * skill that is enabled and enabled on the agent link (`agents.enabled` is ignored).
   */
  usedByCounts(workspaceId: string): Promise<Map<string, number>>;
}

/** Lists the clone's files that match the search roots (sorted, symlinks skipped). */
export type CloneDocs = (root: string, match: (relPath: string) => boolean) => Promise<ScannedDoc[]>;

/** Reads one document from a clone; never throws, never reads outside the clone. */
export type ReadDocText = (
  root: string,
  rel: string,
  opts: { maxBytes: number },
) => Promise<ContainedTextResult>;

/** The agent's effective skills in link order (structurally `AgentsRepository`). */
export interface EffectiveSkillsSource {
  effectiveSkills(agentId: string): Promise<{ id: string; name: string }[]>;
}

export interface TokenCounter {
  count(text: string): number;
}
