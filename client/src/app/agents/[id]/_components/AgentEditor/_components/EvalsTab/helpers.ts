import type { EvalCaseResult } from "@devdigest/shared";

/** i18n key (under `eval.result`) for a case's result in the latest done run. */
export function resultKey(result: EvalCaseResult): `result.${EvalCaseResult}` {
  return `result.${result}`;
}
