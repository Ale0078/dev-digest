/** Caps and fixed texts of the PR brief. Caps are enforced by code, never by the prompt or the schema. */

/** Token budget of the model input (system + user), SPEC-02 AC-13. */
export const MAX_INPUT_TOKENS = 8000;
/** Feature-model key and log call name. */
export const CALL_NAME = 'risk_brief' as const;
/** Caller files handed to the model as the blast-radius file list. */
export const MAX_BLAST_FILES = 100;
/** Callers kept per changed symbol in the stored blast radius. */
export const MAX_CALLERS_PER_SYMBOL = 20;

/** Inventory reasons (shown to the user, so they never carry PR, issue or document text). */
export const REASON = {
  intentMissing: 'No intent has been detected for this PR',
  intentStale: 'Intent was classified for an earlier commit of this PR',
  blastFailed: 'Blast radius could not be computed',
  blastNoSymbols: 'No changed symbols were found (repository not indexed or not cloned)',
  blastDegraded: 'Computed without the repository index, so it may be incomplete',
  budgetDropped: 'removed to fit the 8,000-token input budget',
  roleTotals: 'replaced by role-group totals',
  docCut: 'Document cut to the per-document token limit',
  docMissing: 'Document not found in the clone',
  docNotReadable: 'Document is not readable',
  docNotCloned: 'Repository is not cloned',
  issueFailed: 'fetch failed',
} as const;
