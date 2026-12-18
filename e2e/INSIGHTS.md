# Insights — e2e

Non-obvious lessons for this module. Append-only, newest first inside each section.
Written via the `engineering-insights` skill — see `.claude/skills/engineering-insights/SKILL.md`.

## What Works
<!-- Approaches and solutions that worked here, verified in a session. -->

## What Doesn't Work
<!-- Dead ends and antipatterns: what was tried, why it failed, what to do instead. -->

## Codebase Patterns
<!-- Conventions and architectural decisions the code alone does not make obvious. -->

## Tool & Library Notes
<!-- Dependency, tooling, and CI quirks. -->

### 2026-11-26 · agent-browser: `click` takes `xpath=…`, but `wait <selector>` didn't match it; use `wait --fn`
**What:** In CI, `["click", "xpath=//span[@aria-label='…']//button"]` worked. A following `["wait", "xpath=…//button[@aria-checked='true']"]` still timed out, even though the failure screenshot showed the switch on. `["wait", "--fn", "!!document.querySelector('span[aria-label=\"…\"] button[aria-checked=\"true\"]')"]` passed. **Why it matters:** For state assertions such as aria-checked or a toggle being on, use `wait --fn` with a CSS `querySelector`, not an xpath selector. **Where:** `e2e/specs/08-skills.flow.json` (step "toggle is on")

## Recurring Errors & Fixes
<!-- Exact error text → root cause → fix. -->

### 2026-12-18 · Flow 09 "changed symbol is listed" times out: the API's 120 req/min limit, not the blast card
**What:** On the M7 multi-agent branch, CI failed every time at `agent-browser wait --text rateLimit` in `09-blast-radius`. The screenshot showed the PR page loaded, with the Blast radius card below the fold. `document.body.innerText` at the failure read "Could not load the blast radius" and "Couldn't load the PR brief", and the API log had `statusCode: 429` for `/pulls/:id/blast` and `/brief`. The suite shares one browser and one IP, so all flows spend the API's `@fastify/rate-limit` budget (`max: 120, timeWindow: '1 minute'`, `server/src/app.ts`), and flow 09 comes last. `main` was just under the limit. The branch added two requests per PR-page visit (`/agents/run-estimates` from the closed picker, `/multi-agent-runs` for a header button), which pushed 09 over it. Fix: no new request on a page the flows visit often. Fetch lazily when a control opens (`enabled: open`), or derive from data already loaded (`multi_agent_run_id` on `/pulls/:id/runs`). Don't raise the limit. **Why it matters:** Any new per-page query on the PR list or detail page can break the LAST flows with a failure that looks unrelated. When a late flow fails on missing data, grep the API log for 429 first. **Where:** `server/src/app.ts` (rate limit), `e2e/specs/09-blast-radius.flow.json`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`

### 2026-12-18 · Locally against `next start`, flows 04/05/09 can fail at "open the PR row" (a race CI doesn't hit)
**What:** With a production build on a fast laptop, `find text "Add rate limiting…" click` runs right after `wait --url /pulls`, while the list still shows "Loading pull requests…", and fails with "No element found by text". CI was slow enough to pass. To reach later steps while debugging locally, add a `wait --text <row title>` step before the click in a scratch copy of the specs. Also run `agent-browser close` and reseed between runs: a kept session holds a stale `dd-repo` id. **Why it matters:** This local failure is a timing artifact, not the bug you are chasing. **Where:** `e2e/specs/04-pr-findings.flow.json`, `05-pr-diff.flow.json`, `09-blast-radius.flow.json`

### 2026-12-05 · "Element … is covered by <div> at its click point": the sticky PR header
**What:** On the PR detail page, `PrDetailHeader` is `position: sticky; top: 0; z-index: 5`. Once earlier steps scroll the page down, agent-browser scrolls a target above the viewport only to the top edge, where the header covers it, and the click fails. Before `e2e/run.ts` started printing stderr, CI showed only `Command failed: agent-browser find … click`, which looked like a role/name mismatch and wasn't one. Fix: click controls near the top of a card (such as the Blast radius Tree/Graph toggle) before steps that scroll further down, or order the flow so nothing has to scroll back up. **Why it matters:** Changing the locator (role → text) does not help; only the step order does. **Where:** `e2e/specs/09-blast-radius.flow.json`, `client/.../PrDetailHeader/styles.ts` (`root`), `e2e/run.ts` (stderr in the step detail)

### 2026-11-27 · `./scripts/e2e.sh` without `agent-browser` boots the stack, then fails 0/8 with `spawn agent-browser ENOENT`
**What:** On a machine without the CLI the script prints `agent-browser not found — install once: npm i -g agent-browser && agent-browser install`, still starts the throwaway Postgres (:5433, migrations + seed applied), the API (:3101) and web (:3100), and then every flow fails with `✗ load the app root — spawn agent-browser ENOENT`. That failure comes from the missing binary, not from the code under test. A second run started right after the first one sat at `waiting for web :3100` until killed, and left a `tsx src/server.ts` process and the `devdigest-e2e-postgres` container behind. **Why it matters:** Install the CLI before treating an e2e result as evidence. If a run hangs, kill the `e2e.sh` processes and `docker rm -f devdigest-e2e-postgres` before retrying. Migrations applying cleanly in that run does count as proof that a new migration is valid against the seeded schema. **Where:** `scripts/e2e.sh`

### 2026-11-26 · `wait --text` fails on text styled with CSS `textTransform: uppercase`
**What:** `08-skills` failed at `agent-browser wait --text "Not imported, never executed"`, even though the CI screenshot showed the section. The title has `textTransform: "uppercase"`, so the rendered text is "NOT IMPORTED, NEVER EXECUTED", and `wait --text` is a case-sensitive match against that rendered text. The fix is to wait for nearby text that isn't transformed (the hint "These files from the archive are ignored"). **Why it matters:** Before you target a section title or label, check its styles for `textTransform`; the `messages/*.json` string isn't what the browser matches. The failure screenshot (`e2e-failure` artifact, `08-skills-fail.png`) tells a test bug from a UI bug in one look. **Where:** `e2e/specs/08-skills.flow.json`, `client/src/app/skills/_components/ImportDrawer/styles.ts` (`sectionTitle`)

## Session Notes
<!-- Dated summaries — only for sessions that produced at least one insight above. -->

## Open Questions
<!-- Unresolved or unverified — not yet safe to act on. -->
