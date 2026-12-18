import type { FindingRecord, EvalExpectationKind } from "@devdigest/shared";

/** Expectation kind a finding becomes: accepted → must_find, dismissed → must_not_flag. */
export function kindFor(f: Pick<FindingRecord, "accepted_at" | "dismissed_at">): EvalExpectationKind {
  return f.accepted_at ? "must_find" : "must_not_flag";
}

/** Whether the finding already carries a decision (accepted or dismissed). */
export function isDecided(f: Pick<FindingRecord, "accepted_at" | "dismissed_at">): boolean {
  return !!f.accepted_at || !!f.dismissed_at;
}

export interface EvalOwner {
  agentId: string;
  agentName: string;
}

/** Owner of a case made from a review's finding; a review without a resolvable agent has none. */
export function evalOwnerOf(review: { agent_id: string | null; agent_name?: string | null }): EvalOwner | null {
  return review.agent_id && review.agent_name ? { agentId: review.agent_id, agentName: review.agent_name } : null;
}
