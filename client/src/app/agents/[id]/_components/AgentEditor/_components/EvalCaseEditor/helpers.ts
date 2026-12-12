import { ApiError } from "@/lib/api";

/** Starting text of the expectations textarea for a new case. */
export const NEW_EXPECTATIONS_TEXT = `[
  { "kind": "must_find", "file": "", "start_line": 1, "end_line": 1 }
]`;

/** Where a save error belongs: next to the diff field (422 with details.field) or next to the JSON. */
export function errorTarget(err: unknown): { target: "diff" | "expectations"; message: string } {
  const message = err instanceof Error ? err.message : "";
  const field =
    err instanceof ApiError && err.details && typeof err.details === "object"
      ? (err.details as { field?: unknown }).field
      : undefined;
  return { target: field === "input_diff" ? "diff" : "expectations", message };
}
