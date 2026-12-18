/* The three eval metrics with their colours and i18n keys; shared by the dashboard,
   the agent eval page, the Compare dialog and the Evals tab. */
export const EVAL_METRICS = [
  { field: "recall", key: "recall", color: "var(--accent)" },
  { field: "precision", key: "precision", color: "var(--ok)" },
  { field: "grounding_pass_rate", key: "grounding", color: "var(--warn)" },
] as const;
