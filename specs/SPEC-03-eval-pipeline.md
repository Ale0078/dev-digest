# Spec: Eval pipeline — regression suite for the review agent
Spec ID: SPEC-03
Status: approved
Supersedes: none
Modules: server, client, reviewer-core
Milestone: M6
Related: README.md#roadmap (M6 "Eval pipeline"), specs/designs/eval-pipeline/, SPEC-02 (specs/SPEC-02-pr-brief.md), specs/plans/line-numbered-diff.md
Approved: 2026-12-12

## Problem and user
An agent author in DevDigest changes a reviewer agent's system prompt, model or linked skill and cannot tell whether
the agent got better or worse. Today the only signal is reading new reviews on different PRs, which is not comparable
from one change to the next. Accept and dismiss decisions on findings already exist, but nothing turns them into a
repeatable test. With this feature the author turns accepted findings into `must_find` expectations and dismissed
findings into `must_not_flag` expectations, keeps them as a curated set of eval cases next to their source findings,
runs the agent on a frozen snapshot of that set, and reads recall, precision, grounding pass rate and the number of
invalid citations, scored by code without an LLM judge. Every run records the model, prompt version, dataset version
and cost, and two runs can be compared side by side.

## Goals / Non-goals
### Goals
- G1 An author builds a curated eval set for an agent from real accepted and dismissed findings, reviewing every
  expectation before it counts.
- G2 An author runs the agent on a frozen snapshot of its confirmed cases; later edits never change a past run.
- G3 Each run is scored mechanically (same file plus overlapping line range), with zero LLM calls in scoring.
- G4 Each run shows recall, precision, grounding pass rate, invalid citations, unlabeled findings, passed cases,
  model, prompt version, dataset version and cost; two runs can be compared.
- G5 An Eval Dashboard in the sidebar shows the latest runs and statuses of every agent of the workspace.
- G6 `cd server && pnpm verify:l06` proves the scoring and snapshot rules with no model and no API key.

### Non-goals
- LLM-as-judge. A future quality-of-explanation score is a separate metric and never part of mechanical recall.
- Eval cases owned by skills (`owner_kind = skill`); only agent-owned cases are in scope.
- A line tolerance window (±N lines); overlap is strict (see "Limitations of the scoring rule").
- Cancelling an eval run (UX7 rejected).
- A "what changed" configuration table and a dataset-version mismatch warning in Compare (UX5 rejected).
- Mockup items outside the task (Q7): "Promote vN", "Run all agents", "Run case" for a single case, "Run on save",
  the "30 days" filter, the "Files" input tab and the "Finding skeleton" button in the case editor.
- The "Learn" and "Reply to author" buttons shown on the finding card in mockup 01.
- Seeding eval cases; the 8 curated cases are created through the UI (Q3).
- Repository-intelligence context (callers, repo map, rank notes) in eval runs.
- Changes to the review engine's grounding rule, or to `mcp/` tools. The review engine's prompt rendering is in scope
  only for the line-numbered diff (AC-87, D18).
- CI gating on eval metrics, and plugin export or import of eval cases.

## Glossary
- **Agent** — a reviewer agent in the DevDigest product, never a Claude Code subagent. Not related to the root
  `evals/` package, which evaluates Claude skills and subagents.
- **Eval case** — a stored test owned by one agent: a name, a frozen input (unified diff text plus PR title and
  body), one or more expectations, notes, and a status.
- **Expectation** — one `{kind, file, start_line, end_line}` item of a case, plus optional severity, category and
  title for display. `kind` is `must_find` or `must_not_flag`.
- **must_find** — the agent is expected to report a finding at this file and line range.
- **must_not_flag** — the agent is expected not to report a finding at this file and line range (a known false
  positive).
- **Draft / confirmed** — a case's status. Only confirmed cases enter a run. Cases from dismissed findings start as
  draft.
- **Dataset** — the confirmed cases of one agent.
- **Dataset version** — an integer per agent, increased by 1 on every create, edit, confirm or delete of one of its
  cases.
- **Eval run** — one execution of an agent over a snapshot of its dataset.
- **Snapshot** — the copy of the confirmed cases and of the agent configuration taken when a run starts.
- **Configuration snapshot** — provider, model, system prompt, prompt version, strategy, and the linked enabled
  skills with their versions, as of run start.
- **Prompt version** — the agent's configuration version number at run start.
- **Grounded finding** — an agent finding the review engine kept in its grounding gate (its file is in the diff and
  its line range intersects a diff hunk).
- **Invalid citation** — an agent finding the review engine dropped in its grounding gate.
- **Found / hit** — a `must_find` expectation is found, a `must_not_flag` expectation is hit, when a grounded
  finding of the same case names the same file path and its line range overlaps the expectation's range.
- **Unlabeled finding** — a grounded agent finding that overlaps no expectation of its case.
- **Grounding pass rate** — grounded findings divided by all findings the review engine returned before grounding.
  The UI labels it "Citation accuracy" / "CITE", as in the mockups and the existing `eval` messages.
- **Case passed** — all `must_find` expectations of the case are found and no `must_not_flag` expectation is hit.
- **Sensitivity test** — three runs on one dataset version: baseline prompt, changed prompt, deliberately bad prompt.

### Scoring rule
- Two line ranges overlap when `a.start_line <= b.end_line` and `b.start_line <= a.end_line` (inclusive bounds).
- File paths are compared as exact strings.
- Recall = found `must_find` ÷ all `must_find` in the snapshot (summed over the run's scored cases).
- Precision = found `must_find` ÷ (found `must_find` + hit `must_not_flag`). Unlabeled findings are not in precision;
  they are reported as a separate count (Q4).
- Several findings overlapping one expectation count it once. One finding overlapping two expectations counts for
  both.

### Limitations of the scoring rule
These are accepted, documented limits of code-only location matching (RS2: published benchmarks use an LLM judge or
exact-line matching, not this rule):
- Right place, wrong claim: a finding at the expected lines about a different problem still counts as found.
- Off by a few lines: a correct finding anchored next to, but not overlapping, the expected range is missed. The
  line-numbered diff (AC-87, D18) removes the model's own line counting as a cause, but the scoring rule stays strict.
- Broad ranges: a finding with a wide line range overlaps more expectations and can be found or hit by chance.
- Unlabeled findings do not lower precision, so a new valid or invalid finding outside the labelled lines is only
  visible in the unlabeled count.
- Expectations are tied to the frozen diff of the case; they do not follow later commits, rebases or renames.
- Only new-side line numbers of the diff are meaningful, as in the review engine's grounding gate.
- Eval runs from before and after the line-numbered diff change (D18) are not directly comparable: the model input
  differs, and the configuration snapshot records no review engine version, so Compare and the trend chart do not
  show the change.

## User stories
- US1 As an agent author, I want to turn an accepted or dismissed finding into an eval case, so that real review decisions become regression tests.
- US2 As an agent author, I want to review and edit a case's expectations and confirm drafts before they count, so that the set holds only expectations I agree with.
- US3 As an agent author, I want to run the agent on a frozen snapshot of its confirmed cases, so that later edits never change past results.
- US4 As an agent author, I want recall, precision, grounding pass rate and invalid citations for each run, so that I can judge quality without reading every finding.
- US5 As an agent author, I want a run history and a comparison of two runs with model, prompt version, dataset version and cost, so that I can decide whether a change helped.
- US6 As a workspace user, I want an Eval Dashboard in the sidebar with the latest runs and statuses of every agent, so that I can spot regressions across agents.
- US7 As a developer, I want `pnpm verify:l06` to prove the scoring and snapshot rules without a model, so that the pipeline is checked for free.

## Acceptance criteria (EARS)
- AC-1 [state] (US1) WHILE a finding is accepted or dismissed and its review has an agent, the client shall show an enabled "Turn into eval case" action on that finding's card.
  Verify: test · unit — FindingCard renders an enabled "Turn into eval case" button for an accepted and for a dismissed finding.
- AC-2 [state] (US1) WHILE a finding is neither accepted nor dismissed, the client shall show the "Turn into eval case" action disabled with the hint "Accept or dismiss the finding first".
  Verify: test · unit — the button is disabled and the hint text is present for an untouched finding.
- AC-3 [event] (US1) WHEN the user clicks "Turn into eval case", the client shall open a preview dialog pre-filled with the case name from the finding title, the expectation kind, the file, the line range and the owning agent.
  Verify: test · unit — the dialog shows `must_find` for an accepted finding, `must_not_flag` for a dismissed one, and the finding's file and lines.
- AC-4 [event] (US1) WHEN the user saves the preview of an accepted finding, the server shall store a confirmed eval case for the finding's agent with one `must_find` expectation on the finding's file and line range.
  Verify: test · integration — after the request, the agent's case list holds one confirmed case with that expectation.
- AC-5 [event] (US1) WHEN the user saves the preview of a dismissed finding, the server shall store a draft eval case for the finding's agent with one `must_not_flag` expectation on the finding's file and line range.
  Verify: test · integration — after the request, the agent's case list holds one draft case with that expectation.
- AC-6 [event] (US1) WHEN the server stores an eval case from a finding, the server shall copy the PR's stored diff, title and body into the case as its frozen input.
  Verify: test · integration — after the PR's stored files are changed, the case still returns the original diff text.
- AC-7 [unwanted] (US1) IF the finding's file has no stored patch in the PR's diff, THEN the server shall reject the conversion with a 422 error that the client shows as "This finding's file is not in the stored diff".
  Verify: test · integration — a finding on a file with a null patch gets 422 and no case is stored.
- AC-8 [state] (US1) WHILE an eval case created from a finding exists, the client shall show that finding's action as "Open eval case", linked to the existing case.
  Verify: test · unit — FindingCard with a linked case shows "Open eval case" and clicking it opens that case.
- AC-9 [unwanted] (US1) IF a conversion request arrives for a finding that already has an eval case, THEN the server shall return 409 with the existing case id.
  Verify: test · integration — the second request gets 409 with the first case's id and the case count stays 1.
- AC-10 [unwanted] (US1) IF the finding's review has no agent, THEN the server shall reject the conversion with a 422 error that the client shows as "Findings without an agent cannot become eval cases".
  Verify: test · integration — a finding of an agent-less review gets 422 and no case is stored.
- AC-11 [unwanted] (US1, US3) IF a request names an eval case, eval run, agent or finding of another workspace, THEN the server shall respond 404.
  Verify: test · integration — every eval route called with an id from a second workspace returns 404.
- AC-12 [event] (US2) WHEN the user opens an eval case, the client shall show its name, input diff, PR title and body, and its expectations as editable JSON with a "valid JSON" or "invalid JSON" indicator.
  Verify: test · unit — the case editor renders all fields and the indicator switches when the JSON is broken.
- AC-13 [event] (US2) WHEN the user saves an edited case, the server shall store the new name, expectations and notes.
  Verify: test · integration — a GET after the save returns the edited values.
- AC-14 [unwanted] (US2) IF the edited expectations fail the expectation schema, THEN the client shall disable Save and show the schema error next to the JSON editor.
  Verify: test · unit — `start_line` greater than `end_line`, an empty file, or an unknown kind disables Save and shows the error.
- AC-15 [unwanted] (US2) IF a save request carries expectations that fail the expectation schema, THEN the server shall respond 422 with the failing field path and store nothing.
  Verify: test · integration — an invalid payload gets 422 with the field path and the case is unchanged.
- AC-16 [unwanted] (US2) IF an expectation names a file that is not in the case's input diff, THEN the server shall reject the save with a 422 error naming that file.
  Verify: test · integration — the response names the file and the case is unchanged.
- AC-17 [event] (US2) WHEN the user clicks Confirm on a draft case, the server shall mark the case as confirmed.
  Verify: test · integration — the case status changes from draft to confirmed.
- AC-18 [ubiquitous] (US2) The client shall show on each case row a badge with its expectation kinds and a badge with its status, draft or confirmed.
  Verify: test · unit — rows for a draft `must_not_flag` case and a confirmed `must_find` case show the matching badges as text.
- AC-19 [event] (US2) WHEN the user clicks Delete on a case, the client shall ask for confirmation before it sends the delete request.
  Verify: test · unit — no delete request is sent until the confirmation is accepted.
- AC-20 [event] (US2) WHEN the user confirms the deletion of a case, the server shall delete the case.
  Verify: test · integration — the case no longer appears in the agent's case list.
- AC-21 [event] (US2) WHEN the user saves a new case from "New eval case" with a name, a pasted diff, a PR title and body, and expectations, the server shall store it as a confirmed case of that agent.
  Verify: test · integration — the new case appears confirmed in the agent's case list.
- AC-22 [unwanted] (US2) IF a pasted diff is larger than 500 KB or does not parse as a unified diff, THEN the server shall respond 422 with a message that the client shows next to the diff field.
  Verify: test · integration — a 600 KB diff and a non-diff text both get 422 and no case is stored.
- AC-23 [event] (US2) WHEN a case of an agent is created, edited, confirmed or deleted, the server shall increase that agent's dataset version by 1.
  Verify: test · integration — four operations raise the dataset version from n to n+4.
- AC-24 [ubiquitous] (US2) The client shall render case diffs, PR titles and bodies, finding text, expectations and system prompts as plain text, never as HTML.
  Verify: test · unit — a case whose PR body contains `<img src=x onerror=alert(1)>` renders that string as text and no `img` element exists.
- AC-25 [state] (US2) WHILE an agent has no eval cases, the client shall show on its Evals tab an empty state saying that cases come from accepted or dismissed findings or from "New eval case".
  Verify: test · unit — the Evals tab of an agent with no cases shows the empty-state text and the "New eval case" button.
- AC-26 [event] (US3) WHEN the user clicks "Run all evals" or "Run eval", the client shall show a confirmation with the number of confirmed cases and the cost of the agent's last eval run before the run starts.
  Verify: test · unit — the confirmation shows "8 cases" and the last run's cost, or "—" when there is no previous run.
- AC-27 [event] (US3) WHEN an eval run starts, the server shall store a snapshot of the agent's confirmed cases together with the current dataset version.
  Verify: test · integration — the run's stored cases equal the confirmed cases and its dataset version equals the agent's at start.
- AC-28 [event] (US3) WHEN an eval run starts, the server shall store the configuration snapshot of the agent.
  Verify: test · integration — the run returns provider, model, system prompt, prompt version, strategy and the linked enabled skills with their versions.
- AC-29 [ubiquitous] (US3) The server shall leave draft cases out of a run's snapshot.
  Verify: test · integration — with 3 confirmed cases and 1 draft, the run snapshot holds 3 cases.
- AC-30 [ubiquitous] (US3) The server shall run each case of a run with the configuration snapshot on the case's frozen diff, PR title and body only, without repository-intelligence context.
  Verify: test · integration — the prompt recorded by the fake LLM provider holds the case diff and no repo-map or callers block.
- AC-31 [event] (US3) WHEN a case or the agent is edited after a run has started, the server shall score that run with the snapshot taken at start.
  Verify: test · unit — a case's expectation edited after start leaves the run's per-case result and metrics unchanged.
- AC-32 [ubiquitous] (US3) The server shall keep every past run with its per-case results after the cases of its snapshot are edited or deleted.
  Verify: test · integration — after a snapshot case is deleted, the run still lists that case with its result.
- AC-33 [unwanted] (US3) IF the agent has no confirmed cases, THEN the server shall reject the run request with a 422 error "No confirmed eval cases".
  Verify: test · integration — an agent with only draft cases gets 422 and no run is stored.
- AC-34 [state] (US3) WHILE the agent has no confirmed cases, the client shall show "Run all evals" disabled with the hint "Add or confirm a case first".
  Verify: test · unit — the button is disabled and the hint is present.
- AC-35 [unwanted] (US3) IF an eval run of the same agent is already in progress, THEN the server shall reject the new run request with 409.
  Verify: test · integration — a second request during a running run gets 409 and the run count stays 1.
- AC-36 [state] (US3) WHILE an eval run of the agent is in progress, the client shall show "Run all evals" disabled.
  Verify: test · unit — the button is disabled while the latest run status is running.
- AC-37 [state] (US3) WHILE an eval run is in progress, the client shall show its progress as "k/N cases" on the agent's Evals tab and on the Eval Dashboard.
  Verify: test · unit — with 3 of 8 cases finished, both views show "3/8 cases".
- AC-38 [state] (US3) WHILE an eval run is in progress, the client shall refresh its progress at least every 5 s.
  Verify: test · unit — with fake timers, a new progress request is made within 5 s.
- AC-39 [event] (US3) WHEN the page is reloaded during an eval run, the client shall show that run's current progress from the server.
  Verify: test · unit — a fresh mount with a running run from the API shows "k/N cases" and the disabled run button.
- AC-40 [unwanted] (US3) IF the review engine fails on a case, THEN the server shall record that case as error with the error message and continue with the next case.
  Verify: test · integration — with a fake provider failing on case 2 of 3, cases 1 and 3 are scored and case 2 shows the error message.
- AC-41 [event] (US3) WHEN the last case of a run finishes, the server shall set the run status to done when no case errored, partial when at least one case errored and one succeeded, and failed when every case errored.
  Verify: test · unit — the status helper returns done, partial and failed for the three mixes.
- AC-42 [unwanted] (US3) IF the provider of the agent's model has no API key configured, THEN the server shall reject the run request with an error that names Settings → API Keys.
  Verify: test · integration — with no key configured, the response is a 4xx whose message names "Settings → API Keys" and no run is stored.
- AC-43 [unwanted] (US3) IF the server restarts while an eval run is in progress, THEN the server shall mark that run as failed on boot.
  Verify: test · integration — a run row left running is failed after the boot routine.
- AC-44 [ubiquitous] (US3) The server shall store with every eval run its dataset version, configuration snapshot, model, provider and cost.
  Verify: test · integration — a finished run returns all five values, with cost `null` when unknown.
- AC-45 [event] (US3) WHEN an agent is deleted, the server shall delete its eval cases and eval runs.
  Verify: test · integration — after the agent is deleted, its cases and runs return 404.
- AC-46 [ubiquitous] (US4) The server shall count a `must_find` expectation as found when a grounded finding of the same case names the same file path with a line range that overlaps the expectation's range.
  Verify: test · unit — same file with ranges 10–12 and 12–15 is found; same file 10–12 and 13–15, or a different file, is not.
- AC-47 [ubiquitous] (US4) The server shall count a `must_not_flag` expectation as hit when a grounded finding of the same case names the same file path with an overlapping line range.
  Verify: test · unit — an overlapping finding marks the expectation hit; a non-overlapping one does not.
- AC-48 [ubiquitous] (US4) The server shall count an expectation once when two or more findings overlap it.
  Verify: test · unit — three findings on one `must_find` give recall 1/1, not 3/1.
- AC-49 [ubiquitous] (US4) The server shall use only grounded findings when it matches expectations.
  Verify: test · unit — a dropped finding on the expected lines leaves the `must_find` expectation missed.
- AC-50 [ubiquitous] (US4) The server shall compute a run's recall as found `must_find` expectations divided by all `must_find` expectations of its scored cases.
  Verify: test · unit — 3 found of 4 gives 0.75.
- AC-51 [ubiquitous] (US4) The server shall compute a run's precision as found `must_find` expectations divided by the sum of found `must_find` and hit `must_not_flag` expectations.
  Verify: test · unit — adding one hit `must_not_flag` to a fixture with 1 found `must_find` lowers precision from 1.0 to 0.5.
- AC-52 [ubiquitous] (US4) The server shall compute a run's grounding pass rate as grounded findings divided by all findings the review engine returned before grounding.
  Verify: test · unit — 8 grounded of 10 returned gives 0.8.
- AC-53 [ubiquitous] (US4) The server shall store a run's invalid-citation count as the number of findings the review engine dropped in grounding.
  Verify: test · unit — 2 dropped findings give an invalid-citation count of 2.
- AC-54 [ubiquitous] (US4) The server shall store a run's unlabeled-finding count as the number of grounded findings that overlap no expectation of their case.
  Verify: test · unit — one grounded finding on unlabelled lines gives a count of 1 and leaves precision unchanged.
- AC-55 [ubiquitous] (US4) The server shall mark a case as passed when all its `must_find` expectations are found and none of its `must_not_flag` expectations is hit.
  Verify: test · unit — a case with one missed `must_find`, and a case with one hit `must_not_flag`, are both failed.
- AC-56 [ubiquitous] (US4) The server shall leave errored cases out of a run's metric numerators and denominators.
  Verify: test · unit — a run with one errored case has the same metrics as the run without it.
- AC-57 [unwanted] (US4) IF a metric's denominator is zero, THEN the client shall show "—" for that metric.
  Verify: test · unit — a run where the agent returned no findings shows "—" for precision and grounding pass rate.
- AC-58 [state] (US4) WHILE a run's status is partial, the client shall show the number of scored cases out of all snapshot cases next to its metrics.
  Verify: test · unit — a partial run with 7 of 8 scored shows "7/8 scored".
- AC-59 [ubiquitous] (US4) The client shall show for each run its recall, precision, grounding pass rate, invalid-citation count, unlabeled-finding count and passed cases out of the total.
  Verify: test · unit — a run row renders the six values from a fixture.
- AC-60 [event] (US4) WHEN the user opens a run, the client shall show per case its expectations, the agent's findings, which expectations were found, missed or hit, and its invalid citations.
  Verify: test · unit — the run detail of a fixture lists one found, one missed and one hit expectation and one invalid citation.
- AC-61 [ubiquitous] (US4) The client shall show on the agent's Evals tab the metrics of the latest done run and, for each case, its result in that run as passed, failed, error or never run.
  Verify: test · unit — the tab renders metric cards and four case rows with the four statuses as text.
- AC-62 [ubiquitous] (US5) The client shall list an agent's eval runs newest first with run time, status, model, prompt version, dataset version, recall, precision, grounding pass rate, passed cases and cost.
  Verify: test · unit — the history table renders the columns in that order for two fixture runs, newest first.
- AC-63 [unwanted] (US5) IF the cost of at least one scored case of a run is unknown, THEN the server shall store the run's cost as unknown.
  Verify: test · unit — a run with one case cost `null` has run cost `null`.
- AC-64 [unwanted] (US5) IF a run's cost is unknown, THEN the client shall show "—" as its cost.
  Verify: test · unit — the cost cell shows "—" and never "$0.00".
- AC-65 [state] (US5) WHILE exactly two runs are selected in the run history, the client shall enable the Compare button.
  Verify: test · unit — Compare is disabled with 0, 1 or 3 runs selected and enabled with 2.
- AC-66 [event] (US5) WHEN the user clicks Compare, the client shall show for the older and the newer run the recall, precision, grounding pass rate and cost, each with the newer-minus-older difference.
  Verify: test · unit — runs at 78 % and 82 % recall show "78% → 82%" with "+4pt".
- AC-67 [event] (US5) WHEN the Compare dialog opens, the client shall show a line diff between the system prompts of the two runs' configuration snapshots.
  Verify: test · unit — an added prompt line is marked as added and a removed line as removed.
- AC-68 [event] (US5) WHEN the Compare dialog opens, the client shall show each run's model, prompt version and dataset version.
  Verify: test · unit — the dialog renders both runs' three values.
- AC-69 [event] (US5) WHEN an agent's done run has a lower recall, precision or grounding pass rate than that agent's previous done run, the client shall show an alert banner naming each lower metric and its drop in percentage points.
  Verify: test · unit — a precision drop from 93 % to 91 % shows a banner naming precision and "2pts".
- AC-70 [event] (US5) WHEN the user runs one dataset version with a baseline prompt, a changed prompt and a deliberately bad prompt, DevDigest shall show the changed-prompt run with at least one metric that differs from the baseline run.
  Verify: demonstration · manual — the three runs appear in the history; the Compare dialog of baseline and changed prompt shows a non-zero delta; the result is recorded in the feature PR.
- AC-71 [event] (US5) WHEN the deliberately bad prompt run of the sensitivity test finishes, DevDigest shall show a recall or a precision lower than in the baseline run.
  Verify: demonstration · manual — the Compare dialog of baseline and bad prompt shows a negative recall or precision delta, recorded in the feature PR.
- AC-72 [ubiquitous] (US3) DevDigest shall hold at least 8 confirmed eval cases for the demonstration agent, with at least one `must_find` and one `must_not_flag` case, created through the UI.
  Verify: demonstration · manual — the agent's Evals tab lists 8 or more confirmed cases with both kind badges.
- AC-73 [ubiquitous] (US6) The client shall show an "Eval Dashboard" item in the Skills Lab sidebar group that opens the Eval Dashboard page.
  Verify: test · unit — the sidebar renders the item and it is marked active on the dashboard route.
- AC-74 [ubiquitous] (US6) The client shall show on the Eval Dashboard one card per workspace agent with at least one eval run, with the agent name, model, last run's prompt version, run time, passed cases out of the total, recall, precision and grounding pass rate.
  Verify: test · unit — two agents with runs render two cards with these values; an agent without runs renders no card.
- AC-75 [ubiquitous] (US6) The client shall show on the Eval Dashboard the 20 most recent eval runs of the workspace with agent name, run time, prompt version, status, recall, precision, grounding pass rate and passed cases.
  Verify: test · unit — with 25 fixture runs the table shows the newest 20.
- AC-76 [event] (US6) WHEN the user clicks an agent card on the Eval Dashboard, the client shall open that agent's eval page with metric cards showing the change from the previous done run, a metric trend chart and the run history.
  Verify: test · unit — the agent eval page renders three metric cards with deltas, the trend chart and the history table.
- AC-77 [state] (US6) WHILE the workspace has no eval runs, the client shall show on the Eval Dashboard an empty state with a link to the Agents page.
  Verify: test · unit — the empty-state text and the Agents link render.
- AC-78 [unwanted] (US6) IF loading Eval Dashboard data fails, THEN the client shall show the error message with a Retry button.
  Verify: test · unit — a failed fetch shows the error and Retry refetches.
- AC-79 [ubiquitous] (US2) The client shall show an "Evals" tab in the agent editor that opens from the tab bar and from a `?tab=evals` link.
  Verify: test · unit — the agents page with `?tab=evals` renders the Evals tab and does not fall back to Config.
- AC-80 [ubiquitous] (US7) The server shall provide a `verify:l06` package script that runs only tests that make no LLM call over the network.
  Verify: test · unit — `cd server && pnpm verify:l06` exits 0 with no LLM API key set.
- AC-81 [ubiquitous] (US7) The server shall include in `verify:l06` the scoring tests of AC-46, AC-47, AC-51 and NFR-1.
  Verify: inspection · review — the script's test paths contain these scoring tests.
- AC-82 [ubiquitous] (US7) The server shall include in `verify:l06` the snapshot test of AC-31.
  Verify: inspection · review — the script's test paths contain the snapshot test.
- AC-83 [ubiquitous] (US7) The server shall include in `verify:l06` a test that the server and client copies of the shared contracts are identical.
  Verify: test · unit — the test fails when one byte differs between the two copies.
- AC-84 [ubiquitous] (US7) The server shall include in `verify:l06` a check that `specs/SPEC-03-eval-pipeline.md` exists.
  Verify: test · unit — the check fails when the file is renamed.
- AC-85 [optional] (US7) WHERE Docker is available, the server shall pass a `verify:l06` integration test that applies the eval migrations to a throwaway Postgres and gets a success response from each eval route.
  Verify: test · integration — the test is green on a machine with Docker.
- AC-86 [unwanted] (US7) IF Docker is not available, THEN the server shall skip the `verify:l06` integration test and keep the script's exit code 0.
  Verify: test · integration — with Docker stopped, the test is reported as skipped and `pnpm verify:l06` exits 0.
- AC-87 [ubiquitous] (US4) The review engine shall send the model a diff in which every added and context line carries its new-side line number, inside the untrusted diff block, with a trusted system-message rule to cite those numbers.
  Verify: test · unit — `reviewer-core/test/run.test.ts`: the user message of the model call holds the numbered diff lines after `<untrusted source="diff">`, removed lines carry no number, the system message holds the line-number rule, and the grounding result is unchanged.

## Edge cases
- EC-1 The PR is force-pushed or refreshed after the case is created, so the finding's lines change in the stored PR files → AC-6
- EC-2 The finding's file has no stored patch (binary or oversized file) → AC-7
- EC-3 Multi-file findings: a finding has one file; trifecta evidence on other files is ignored and the expectation uses the finding's own file → AC-4, AC-5
- EC-4 The agent has no cases, or only drafts → AC-33, AC-34, AC-25
- EC-5 Two runs of one agent at the same time → AC-35, AC-36
- EC-6 A case is edited or deleted during a run, or later → AC-31, AC-32
- EC-7 The agent's prompt, model or skills change during a run → AC-31, AC-28
- EC-8 The LLM fails, times out or returns invalid output on one case → AC-40, AC-41
- EC-9 Linking or unlinking a skill does not change the agent's version number, so the prompt version alone does not identify the configuration → AC-28
- EC-10 A finding of a review with no agent → AC-10
- EC-11 The agent owning the cases is deleted → AC-45
- EC-12 The same finding is converted twice → AC-8, AC-9
- EC-13 Several agent findings overlap one expectation → AC-48
- EC-14 One finding overlaps two expectations → AC-46, AC-47
- EC-15 The agent reports findings on lines no expectation covers → AC-54
- EC-16 A finding on the expected lines is dropped by grounding → AC-49, AC-53
- EC-17 The cost of one case is unknown → AC-63, AC-64
- EC-18 No API key for the agent's provider → AC-42
- EC-19 The server restarts during a run → AC-43
- EC-20 Repository-intelligence context changes between runs and makes inputs non-deterministic → AC-30
- EC-21 Seeded data overwrites user-curated cases on restart → non-goal
- EC-22 Ids from another workspace in eval requests → AC-11
- EC-23 A pasted diff is huge or not a diff → AC-22
- EC-24 The agent returns no findings, so precision and grounding have a zero denominator → AC-57
- EC-25 An expectation names a file that is not in the case's diff → AC-16
- EC-26 An untouched finding (neither accepted nor dismissed) → AC-2
- EC-27 The two compared runs used different dataset versions → AC-68
- EC-28 The source finding, review or PR is deleted after the case was created → AC-6
- EC-29 Draft cases at run start → AC-29
- EC-30 The page is reloaded or another tab is open during a run → AC-39
- EC-31 A run is partial → AC-58, AC-56
- EC-32 The model or provider is changed in the agent between runs → AC-28, AC-68
- EC-33 The user wants to stop a paid run midway → non-goal

## Non-functional requirements
- NFR-1 [cost] The server shall make zero LLM calls while it scores a run.
  Verify: test · unit — a fake LLM provider passed to the scoring path records 0 calls.
- NFR-2 [cost] The server shall start exactly one review engine review per confirmed case of a run.
  Verify: test · integration — a run of 3 cases with a single-pass fake provider records 3 structured-completion invocations.
- NFR-3 [security] The server shall validate every eval request body and query against its schema and answer a failure with 422.
  Verify: test · integration — malformed bodies on each eval write route return 422, never 500.
- NFR-4 [performance] The server shall score a run of 50 cases with 20 findings each within 200 ms on the developer machine.
  Verify: analysis · measurement — a timed scoring benchmark over a generated fixture, recorded in the PR.
- NFR-5 [i18n] The client shall take every user-visible eval string from next-intl messages.
  Verify: inspection · review — no hard-coded strings in the new eval components; keys exist in `client/messages/en`.
- NFR-6 [accessibility] The client shall show every case status, run status and metric change with a text label or sign in addition to its colour.
  Verify: inspection · review — each status badge and delta has text (for example "passed", "failed", "+4pt", "−2pt").
- NFR-7 [maintainability] The server and client copies of the shared contracts shall stay byte-identical.
  Verify: test · unit — the `verify:l06` contract-copy test of AC-83 passes.

## Interfaces
- `POST /agents/:id/eval-runs` — new — starts an eval run of the agent over a snapshot of its confirmed cases; returns the run id and status; 422 with no confirmed cases, 409 with a run in progress.
- Eval run read routes (path chosen by the plan) — new — list an agent's runs, read one run with per-case results and progress, and read the workspace dashboard data.
- Eval case routes (path chosen by the plan) — new — create a case from a finding, create a case by hand, list an agent's cases, read, update, confirm and delete a case.
- `POST /findings/:id/accept`, `POST /findings/:id/dismiss` — unchanged — source of the accepted or dismissed decision.
- Agent configuration versions (`agent_versions`) and skill versions (`skill_versions`) — unchanged — read to build the configuration snapshot.
- `eval_cases` table — changed by a new migration — needs expectation kinds, draft or confirmed status, a link to the source finding, and timestamps.
- `eval_runs` table — changed by a new migration — becomes a per-run record with status, progress, dataset version, configuration snapshot, model, provider, metrics and cost.
- `eval_run_results` table — new — per-case result of a run.
- Agent dataset version — new — an integer per agent (storage chosen by the plan).
- Contracts `EvalCase`, `EvalCaseInput`, `EvalRun`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` in `@devdigest/shared` — changed — in both `vendor/shared` copies.
- `PluginEvalCase` contract — unchanged.
- Review engine `reviewPullRequest` — changed — called once per case; the prompt it sends renders the diff with
  new-side line numbers plus a trusted cite-these-numbers rule (AC-87). Its grounding gate, the stored diff and the
  `UnifiedDiff` contract — unchanged.
- i18n namespaces `eval` and `prReview` — changed — new strings for the finding action, preview dialog, statuses, compare and progress; `shell` `nav.eval` and `agents` `editor.tabs.evals` — unchanged, reused.
- Sidebar navigation groups — changed — an "Eval Dashboard" item under Skills Lab.
- Agent editor tabs — changed — an "Evals" tab.
- `server/package.json` script `verify:l06` — new.
- MCP tools — unchanged.

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| PR diff copied into a case | stored PR files | PR author via GitHub | untrusted | frozen into the case |
| PR title and body copied into a case | stored PR | PR author via GitHub | untrusted | |
| Pasted diff and PR text of a manual case | case editor | user | untrusted | |
| Expectations JSON | case editor | user | untrusted | schema-validated |
| Finding text copied into a case | stored finding | LLM | untrusted | name and display fields |
| Agent findings of an eval run | review engine | LLM | untrusted | schema-checked and grounded by the review engine |
| System prompt shown in Compare | configuration snapshot | user | untrusted | displayed only |
| Ids in eval routes | client requests | user | untrusted | |
| Accept or dismiss decision | stored finding | user via DevDigest | trusted | |
| Configuration snapshot values | agent and skill versions | DevDigest | trusted | |
| Design: Eval Dashboard and Compare mockups | `specs/designs/eval-pipeline/01-04` | user | trusted (as a source) | |
| Design: Agent editor Evals tab and case editor | `specs/designs/eval-pipeline/05-06` | user | trusted (as a source) | |
| Task brief | user message | user | trusted (as a source) | |
| Line-numbered diff plan | `specs/plans/line-numbered-diff.md` | user decision, 2026-12-12 | trusted (as a source) | basis of AC-87 and D18 |
| Research reports RS1 to RS4 | researcher subagents | web and repo | trusted (as facts only) | |

## Untrusted inputs
- PR diff copied into a case — indirect prompt injection (LLM01) — goes to the LLM only through the review engine's existing untrusted framing, which this feature does not change (AC-30); the line-number prefix is added inside that framing and the cite rule is a trusted constant, never built from the diff (AC-87); shown as plain text (AC-24).
- PR title and body copied into a case — prompt injection and XSS — same framing as the diff (AC-30); rendered as text (AC-24).
- Pasted diff and PR text of a manual case — oversized or malformed payload, prompt injection — 500 KB limit and diff parse check (AC-22); framed as untrusted by the review engine (AC-30); rendered as text (AC-24).
- Expectations JSON — malformed payload — schema check on client and server (AC-14, AC-15, AC-16, NFR-3).
- Finding text copied into a case — improper output handling (LLM05) — rendered as text (AC-24).
- Agent findings of an eval run — misinformation and improper output handling (LLM09, LLM05) — only grounded findings are scored (AC-49); dropped ones are counted as invalid citations (AC-53); rendered as text (AC-24).
- System prompt shown in Compare — XSS — rendered as a plain-text diff (AC-24, AC-67).
- Ids in eval routes — spoofed identifiers — checked against the caller's workspace, 404 otherwise (AC-11).
- Unbounded consumption (LLM10) of paid runs — one review per case (NFR-2), case count and last cost shown before the run (AC-26), one active run per agent (AC-35).

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11 | EC-1, EC-2, EC-3, EC-10, EC-12, EC-22, EC-26, EC-28 | test (unit, integration) |
| US2 | AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-79 | EC-4, EC-23, EC-25 | test (unit, integration) |
| US3 | AC-11, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-72 | EC-4, EC-5, EC-6, EC-7, EC-8, EC-9, EC-11, EC-18, EC-19, EC-20, EC-29, EC-30, EC-32 | test (unit, integration), demonstration |
| US4 | AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-52, AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-87 | EC-13, EC-14, EC-15, EC-16, EC-24, EC-31 | test (unit) |
| US5 | AC-62, AC-63, AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-70, AC-71 | EC-17, EC-27, EC-32 | test (unit), demonstration |
| US6 | AC-73, AC-74, AC-75, AC-76, AC-77, AC-78 | — | test (unit) |
| US7 | AC-80, AC-81, AC-82, AC-83, AC-84, AC-85, AC-86 | — | test (unit, integration), inspection |
| NFR-1 | NFR-1, AC-81 | — | test (unit) |
| NFR-2 | NFR-2 | — | test (integration) |
| NFR-3 | NFR-3 | — | test (integration) |
| NFR-4 | NFR-4 | — | analysis |
| NFR-5 | NFR-5 | — | inspection |
| NFR-6 | NFR-6 | — | inspection |
| NFR-7 | NFR-7, AC-83 | — | test (unit) |

## Decisions
- D1 Q1 spec name and path → `specs/SPEC-03-eval-pipeline.md`; `verify:l06` checks this path (AC-84) — user, 2026-12-12
- D2 Q2 case input → the case stores its own copy of the PR diff plus PR title and body; runs use only that, without repository intelligence (AC-6, AC-30) — user, 2026-12-12
- D3 Q3 source of the 8 curated cases → created by the user through the UI on real findings; the sensitivity test is a manual demonstration recorded in the PR (AC-70, AC-71, AC-72) — user, 2026-12-12
- D4 Q4 precision → found `must_find` ÷ (found `must_find` + hit `must_not_flag`); unlabeled findings are a separate count (AC-51, AC-54) — user, 2026-12-12
- D5 Q5 grounding and pass → grounding pass rate = grounded ÷ all returned findings, invalid citations = dropped count, case passed = all `must_find` found and no `must_not_flag` hit (AC-52, AC-53, AC-55) — user, 2026-12-12
- D6 Q6 versions → integer dataset version per agent, +1 on every create, edit, confirm or delete; each run stores a full case snapshot and a configuration snapshot (AC-23, AC-27, AC-28) — user, 2026-12-12
- D7 Q7 mockup scope → task requirements plus manual "New eval case" and a deterministic alert banner; other mockup-only items are non-goals (AC-21, AC-69) — user, 2026-12-12
- D8 UX1 preview dialog before saving; dismissed findings saved as drafts with Confirm → accepted (AC-3, AC-5, AC-17) — user, 2026-12-12
- D9 UX2 case count and last run cost before a run → accepted (AC-26) — user, 2026-12-12
- D10 UX3 "Open eval case" when a case already exists → accepted (AC-8, AC-9) — user, 2026-12-12
- D11 UX4 kind and status badges; drafts excluded from runs → accepted (AC-18, AC-29) — user, 2026-12-12
- D12 UX5 "what changed" table and dataset-mismatch warning in Compare → rejected; Compare keeps the mockup content and each run's model, prompt version and dataset version (AC-66, AC-67, AC-68) — user, 2026-12-12
- D13 UX6 live "k/N cases" progress that survives a reload → accepted (AC-37, AC-38, AC-39) — user, 2026-12-12
- D14 UX7 cancel a run → rejected, non-goal — user, 2026-12-12
- D15 UX8 per-case run detail → accepted (AC-60) — user, 2026-12-12
- D16 Defaults listed in discovery (strict overlap, one count per expectation, agent-less findings rejected, one active run per agent, partial status on case errors, unknown cost shown as "—", history kept after case deletion) → accepted by the user without changes, 2026-12-12
- D17 RS2 to RS4 research → used as the basis of the scoring limitations, the precision definition and the dataset-version pattern; RS1 repo facts are in the discovery report — spec-creator, 2026-12-12
- D18 Line-numbered diff in the review prompt → in scope for this spec and shipped in the same branch: the review engine renders each added and context diff line with its new-side line number, and a trusted rule tells the model to cite those numbers; the grounding rule and `mcp/` tools stay non-goals (AC-87). Reason: real eval runs showed the model miscounts new-side lines by 2 to 6, so strict-overlap scoring missed correct findings of General Reviewer and API Contract Reviewer (a real SQL injection at `report.ts` lines 36–37 reported at 28, 30–32, 33–35 and 35–38). Runs before and after the change are not directly comparable (see "Limitations of the scoring rule"). Plan: `specs/plans/line-numbered-diff.md` — user, 2026-12-12

## Open questions
- OQ-1 Are metrics summed over all expectations of a run (micro average) or averaged per case? — status: assumed: summed over all expectations of the scored cases (micro average)
- OQ-2 Size limit of a pasted case diff — status: assumed: 500 KB (AC-22)
- OQ-3 Progress refresh interval — status: assumed: at least every 5 s (AC-38)
- OQ-4 Number of recent runs on the Eval Dashboard — status: assumed: 20 (AC-75)
- OQ-5 Run cost when part of the case costs are unknown — status: assumed: the run cost is unknown and shown as "—" (AC-63, AC-64)
- OQ-6 Is the Eval Dashboard filtered by the active repo? — status: assumed: no; it shows all agents of the workspace, because cases are workspace-scoped
- OQ-7 UI label of the grounding pass rate — status: assumed: "Citation accuracy" / "CITE", as in the mockups and the existing `eval` messages
- OQ-8 Confirmation before deleting a case — status: assumed: yes (AC-19)
- OQ-9 What happens to cases and runs of a deleted agent — status: assumed: deleted with the agent (AC-45)
- OQ-10 Scoring performance target — status: assumed: 50 cases × 20 findings within 200 ms (NFR-4)
- OQ-11 Agent dropdown on the agent eval page (mockup 03) — status: assumed: not in scope; navigation is through the dashboard cards and the "All agents" link
- OQ-12 Cost number format (mockups show `$0.23`, the shared formatter shows 4 decimals under $1) — status: assumed: the existing shared cost formatter is used
- OQ-13 Do schema re-asks inside one review count as separate invocations for NFR-2? — status: assumed: no; one review engine review per case is one invocation
- OQ-14 Which run the alert banner compares against — status: assumed: the agent's previous done run, whatever its dataset version
