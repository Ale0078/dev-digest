import type { EvalCaseResult } from "@devdigest/shared";
import type { IconName } from "@devdigest/ui";

/** i18n key (under `eval.result`) for a case's result in the latest done run. */
export function resultKey(result: EvalCaseResult): `result.${EvalCaseResult}` {
  return `result.${result}`;
}

/** Status icon and colour of a case result; the result word is always shown next to it (NFR-6). */
export const RESULT_ICON: Record<EvalCaseResult, { icon: IconName; color: string }> = {
  passed: { icon: "CheckCircle", color: "var(--ok)" },
  failed: { icon: "XCircle", color: "var(--crit)" },
  error: { icon: "AlertTriangle", color: "var(--warn)" },
  never_run: { icon: "Dot", color: "var(--text-muted)" },
};
