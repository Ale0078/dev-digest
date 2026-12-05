# DevDigest corner cases

Domain cases that specs in this repo often miss. Check each one that applies to the feature; each relevant case
becomes an EC-n mapped to an AC, a non-goal, or an open question. Sources are the module `INSIGHTS.md` files and
recorded specs; re-check the current code before you cite any of them.

## Pull requests and diffs
- Empty PR (no changed files), a PR with only binary, renamed, or deleted files.
- Huge diff: over the prompt budget, many files, very long lines. Is it chunked, truncated, or refused?
- Hunks without a section heading (reviewer-core parses headings from the raw diff).
- PR closed, merged, force-pushed, or its branch deleted after import. Is the stored data stale?
- Repo removed from DevDigest, or the GitHub token lost access.
- GitHub rate limit or a 5xx during import.

## Agent runs and reviews
- Run states: running, `done`, `failed`, `cancelled`. What does the feature show for each?
- Data that exists only for `done` runs (e.g. `run_skills` rows), and parts that lag behind the run status (trace).
- Re-runs: several reviews per agent. Most views use "latest review per agent", and that rule has several copies (root
  `INSIGHTS.md`). Does the feature follow it, and does a change to it touch every copy?
- Agent-less reviews and deleted or disabled agents.
- Two runs on the same PR at once; cancelling mid-run; the browser closed mid-run.

## LLM
- Timeout, provider error, rate limit, missing API key for the chosen provider.
- Output that fails the schema (malformed JSON, missing fields, arrays over the limit).
- Cost or token usage unknown (`null`): shown as `—`, never `$0.00`; sums over partly unknown values.
- Model or provider changed in settings between runs: old runs keep their model.
- The LLM output itself is untrusted: see `untrusted-inputs.md`.

## Data and persistence
- Existing rows when the feature ships: backfill, read-time default, or "shows `—` for old data"? (Trace JSON is
  never migrated; new stats fields need a read-time default.)
- Seed data: `./scripts/dev.sh` re-seeds on every start; user-editable seeded rows must not be overwritten.
- Workspace scoping: a skill, agent, or repo from another workspace must not link or show.
- Deletion: what happens to dependent data (findings of a deleted agent, runs of a removed repo)?

## Cross-module
- Shared contracts exist in two copies (server and client `vendor/shared`): a contract change touches both.
- Logic duplicated across modules (latest review per agent; skill block rendering): one change, every copy.
- `mcp/` reads API shapes through its own schemas: a changed response shape must stay compatible or update `mcp/`.
- An error at any hop (GitHub → server → reviewer-core → LLM → server → client or MCP) needs a defined user-visible
  outcome.

## UI
- Popovers inside tables and accordions get clipped; "close on scroll" can close a scrollable popover.
- Long lists in a draggable row: small controls may not receive clicks.
- Number formatting: tokens, cost, durations; very small and very large values.
