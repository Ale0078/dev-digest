import type { Agent, CiFile } from "@devdigest/shared";
import { OPENROUTER } from "@/lib/ci";

/** Characters of a read-only file shown in the preview (the runner bundle is large). */
export const PREVIEW_CHAR_LIMIT = 20_000;

/** The one editable file of the bundle (the workflow). */
export function workflowFile(files: readonly CiFile[]): CiFile | undefined {
  return files.find((f) => f.editable);
}

/** Text shown for a read-only file, cut at the limit; `rest` is the number of hidden characters. */
export function previewText(contents: string): { text: string; rest: number } {
  if (contents.length <= PREVIEW_CHAR_LIMIT) return { text: contents, rest: 0 };
  return { text: contents.slice(0, PREVIEW_CHAR_LIMIT), rest: contents.length - PREVIEW_CHAR_LIMIT };
}

/** Names of the other agents installed in `repo`; a deleted agent is null (AC-83). Information only. */
export function otherAgentNames(
  repo: string,
  others: readonly { repo: string; agent_name: string | null }[],
): (string | null)[] {
  return others.filter((x) => x.repo === repo).map((x) => x.agent_name);
}

/** Whether exporting to `repo` updates this agent's installation or installs it for the first time (AC-7). */
export function repoAction(repo: string, installedRepos: readonly string[]): "update" | "install" {
  return installedRepos.includes(repo) ? "update" : "install";
}

/** Target-step validity: OpenRouter agent and a repository picked (AC-5). */
export function canContinueTarget(agent: Pick<Agent, "provider">, repo: string): boolean {
  return agent.provider === OPENROUTER && repo !== "";
}
