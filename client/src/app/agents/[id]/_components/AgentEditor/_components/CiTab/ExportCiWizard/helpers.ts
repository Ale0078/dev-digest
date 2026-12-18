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

/** The installation of another agent in `repo`, if any (AC-7). */
export function takenBy(
  repo: string,
  taken: readonly { repo: string; agent_name: string | null }[],
): { agent_name: string | null } | null {
  return taken.find((x) => x.repo === repo) ?? null;
}

/** Target-step validity: OpenRouter agent, a repository picked, and it is not taken (AC-5, AC-7). */
export function canContinueTarget(agent: Pick<Agent, "provider">, repo: string, isTaken: boolean): boolean {
  return agent.provider === OPENROUTER && repo !== "" && !isTaken;
}
