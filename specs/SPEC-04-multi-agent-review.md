# Spec: Multi-Agent Review — pick agents, run them in parallel, compare and see where they disagree
Spec ID: SPEC-04
Status: draft
Supersedes: none
Modules: server, client
Milestone: M7
Related: README.md#roadmap (M7 "Multi-agent review · Run Trace / Live Log"), specs/designs/multi-agent-review/, SPEC-03 (specs/SPEC-03-eval-pipeline.md)
Approved: —

## Problem and user
A reviewer in DevDigest uses several specialised reviewer agents (Security, Performance, Junior Mentor…) on one pull
request. Today the PR page can start either one agent or every enabled agent. The agents then run one after another,
and the reviewer cannot see before starting what a run will cost or how long it will take. Afterwards nothing groups
these runs, and the reviewer has to compare each agent's findings by reading them one by one. There is no way to see
where agents agree or disagree on the same code. With this feature the reviewer picks the agents and sees an estimate
from past runs. The chosen agents run in parallel as one multi-run, which is a group of ordinary agent runs. A
Multi-Agent Review page then shows the same runs in a different view: live lane status, each agent's trace, Columns
or Tabs, and, per code location, which agent flagged it and which did not.

## Goals / Non-goals
### Goals
- G1 A reviewer starts a chosen set of agents on one PR in one action, from the PR page or from a Configure run page.
- G2 Before starting, the reviewer sees an estimated duration and cost per agent and for the whole run, based on past
  runs, without paying for an LLM call.
- G3 The chosen agents run in parallel as one multi-run. One agent's failure leaves the others' results intact.
- G4 The reviewer follows each agent's lane, opens each agent's log and trace, and compares the results in Columns or
  Tabs mode, with the existing finding actions at hand.
- G5 The reviewer sees findings on the same code location grouped across agents, with each agent's verdict, and can
  filter to conflicts only.
- G6 Every finding stays attributed to its agent and agent run, as raw material for later per-agent stats.

### Non-goals
- The Compose Review drawer, which curates findings before publishing a review.
- A backend for the Learn action (Memory homework). Learn is shown disabled (D7).
- Reply to author (D7).
- The Per-Agent Stats / Agent Performance page, and the Memory, Agent Performance and CI Runs sidebar items.
- Any change to `agent-runner/` or to a CI module.
- A change to the "latest review per agent" rule. Multi-run reviews are ordinary reviews and feed it as they are.
- MCP tools for multi-runs.
- A concurrency cap or a cost cap for a multi-run (D1).
- A substance or similarity check in the grouping. "Right place, wrong claim" is a stated limitation (D2).
- A reason text for "did not flag" (D3).
- An estimate limited to the agent's current model, an "estimate covers N of M agents" note, and a partial-cost label
  (D18).
- Reshaping the unused multi-agent contracts (`MultiAgentRun`, `AgentColumn`, `Conflict`) (D19).
- A "Cancel all" control, or a cancel control of its own, on the results page (UX3 rejected).
- Mode, agent tab or expanded finding in the page address; opening a finding's tab from a group cell (UX4 dropped,
  D11).
- A live event stream per lane on the results page. Lane status comes from refreshing the runs list; the live log is
  in the run trace drawer (D20).
- Rewording the design's results-header text (UX6 rejected).

## Glossary
- **Agent** — a reviewer agent in the product (Agents page), never a Claude Code subagent.
- **Multi-run** — one launch of a chosen set of agents on one PR. It is a stored group id shared by one ordinary agent
  run per chosen agent, and stores no totals of its own.
- **Agent run (lane)** — one agent's run inside a multi-run. It has a status (`running`, `done`, `failed`,
  `cancelled`), a duration, a cost, a score, and a review with findings.
- **Estimate** — the expected duration and cost of an agent run, computed from that agent's past runs (AC-10, AC-11).
- **Group** — the findings of a multi-run that name the same file and are linked through overlapping line ranges
  (AC-33).
- **Conflict** — a group that at least one `done` agent did not flag, or whose findings have different severities
  (AC-37).
- **Run trace drawer** — the existing side drawer of the PR page, opened from an agent run. It has a Trace tab and a
  Live log tab.
- **Results page** — the Multi-Agent Review page of one multi-run (Columns and Tabs modes).
- **Configure run page** — the Multi-Agent Review page that picks a PR and agents and starts a multi-run.

## User stories
- US1 As a reviewer on a PR page, I want to pick which agents to run in one go, so that I don't have to start them one by one or run every enabled agent.
- US2 As a reviewer, I want to see each agent's expected duration and cost and the total before I start, so that I can decide whether a paid run is worth it.
- US3 As a reviewer, I want the chosen agents to run in parallel as one multi-run with per-agent status, duration and cost, so that I can follow progress and get results in the time of the slowest agent.
- US4 As a reviewer, I want to compare the agents' findings in columns or in tabs with the full finding detail and its actions, so that I can act on findings without leaving the page.
- US5 As a reviewer, I want findings on the same code location grouped across agents, with each agent's verdict and a conflicts-only filter, so that I can see where the agents disagree.
- US6 As a maintainer, I want each finding of a multi-run to stay attributed to its agent and agent run, so that later per-agent stats can be built on it.
- US7 As a reviewer, I want to reopen a multi-run after a reload, from its link or from a list of recent multi-runs, so that I see its results again without paying for a new run.
- US8 As a reviewer, I want to open each agent's live log and run trace from the results page, so that I can see how an agent reached its findings or why it failed.

## Acceptance criteria (EARS)
- AC-1 [event] (US1) WHEN the user opens the Run Review menu on a PR page, the client shall list, in place of the former "Run all / one agent" menu, every enabled agent of the workspace with a checkbox, its name and its estimated duration as "~Ns".
  Verify: test · unit — the menu renders one checkbox row per enabled agent with "~8s" or "—", no row for a disabled agent, and no "Run all" item
- AC-2 [ubiquitous] (US1) The client shall preselect, in the Run Review menu and on the Configure run page, the still-enabled agents of the last agent set launched in this browser, falling back to every enabled agent when no set is stored.
  Verify: test · unit — with a stored set {A, B} and B now disabled only A is checked; with no stored set every enabled agent is checked
- AC-3 [event] (US1) WHEN the user clicks Clear in the Run Review menu, the client shall uncheck every agent.
  Verify: test · unit — after Clear no checkbox is checked and the button reads "Run multi-agent review (0)"
- AC-4 [ubiquitous] (US1) The client shall label the run button in the Run Review menu and on the Configure run page "Run multi-agent review (N)", with N the number of checked agents.
  Verify: test · unit — checking a third agent changes the label from "(2)" to "(3)"
- AC-5 [state] (US1) WHILE no agent is checked or no PR is selected, the client shall disable the "Run multi-agent review (N)" button in the Run Review menu and on the Configure run page.
  Verify: test · unit — the button is disabled with zero checked agents, and on Configure run also with no PR selected
- AC-6 [event] (US1) WHEN the user clicks the run button of the Run Review menu, the client shall send one review request for this PR with exactly the checked agent ids, including a set of one agent.
  Verify: test · unit — the request body carries `agentIds` equal to the checked agents and no `all` or `agentId`
- AC-7 [event] (US1) WHEN a multi-run started from the PR page is accepted by the server, the client shall keep the user on the PR page and show a notice with an "Open multi-agent view" link to that multi-run's results page.
  Verify: test · unit — after a successful start the route is unchanged and the notice links to the results address of the returned multi-run id
- AC-8 [event] (US1) WHEN the user clicks "Configure agents…" in the Run Review menu, the client shall open the Configure run page with this PR preselected.
  Verify: test · unit — the click navigates to the Configure run address with this PR's id and the page shows that PR selected
- AC-9 [state] (US1) WHILE the PR is merged, the client shall show the existing merged-PR warning in the Run Review menu.
  Verify: test · unit — for a merged PR the warning row is rendered above the agent list
- AC-10 [ubiquitous] (US2) The server shall compute an agent's estimated duration as the mean duration of that agent's last 10 runs with status done, across every PR and model of the workspace.
  Verify: test · integration — with 12 done runs and 2 failed runs, the estimate equals the mean duration of the newest 10 done runs
- AC-11 [ubiquitous] (US2) The server shall compute an agent's estimated cost as the mean cost of the runs used in AC-10 whose cost is known.
  Verify: test · integration — with 10 runs of which 2 have unknown cost, the estimate equals the mean of the 8 known costs
- AC-12 [unwanted] (US2) IF an estimated, lane or total duration or cost is unknown, THEN the client shall show "—" in its place, never "0s" or "$0.00".
  Verify: test · unit — an agent without done runs shows "—" as its estimate, and a results header whose lanes all have null cost shows "—" as total cost
- AC-13 [event] (US2) WHEN the set of checked agents on the Configure run page changes, the client shall show the total estimate as the longest known estimated duration and the sum of the known estimated costs of the checked agents, followed by "parallel fan-out".
  Verify: test · unit — for checked estimates 8.2s/$0.06, 7.4s/$0.05, 6.9s/$0.04, 7.1s/$0.05 the line reads "≈ 8.2s · $0.2000 · parallel fan-out" (costs through the existing shared `formatCost`)
- AC-14 [event] (US3) WHEN the server receives a valid review request with a list of agent ids, the server shall create one multi-run holding one new agent run per listed agent and return the multi-run id with each run id before an agent run finishes.
  Verify: test · integration — with a mock LLM that holds every call, a request for 3 agents returns 1 multi-run id and 3 run ids while all 3 runs are running, and the 3 runs share that multi-run
- AC-15 [event] (US3) WHEN the server creates a multi-run, the server shall start every agent run of that multi-run at once, with no concurrency limit.
  Verify: test · integration — with a mock LLM that holds every call, all N agent runs have issued their LLM call before the first call is released
- AC-16 [unwanted] (US3) IF one agent run of a multi-run fails or is cancelled, THEN the server shall complete the other agent runs of that multi-run with their own results.
  Verify: test · integration — with the mock LLM failing for agent B only, agents A and C end done with their findings stored and B ends failed
- AC-17 [unwanted] (US3) IF the agent id list is empty, repeats an id, names an agent or PR outside the caller's workspace, or names a disabled agent, THEN the server shall reject the request with 400, 404 or 422 in that order of cases and create no agent run.
  Verify: test · integration — empty list and repeated id return 400, a foreign agent or PR returns 404, a disabled agent returns 422, and the agent run count is unchanged in each case
- AC-18 [unwanted] (US3) IF a multi-run start request fails, THEN the client shall show the server's error message next to the run button and keep the agent selection.
  Verify: test · unit — with the request mocked to return 422 the message is shown and the checked agents are unchanged
- AC-19 [ubiquitous] (US3) The client shall show a "Multi-Agent Review" item in the sidebar that opens the recent multi-runs page and is marked active on every Multi-Agent Review page.
  Verify: test · unit — the sidebar renders the item, its link opens the Configure run address, and it is active on a results address
- AC-20 [state] (US3) WHILE no PR is selected on the Configure run page, the client shall show the "Pick a pull request first" empty state in place of the agent list.
  Verify: test · unit — without a selected PR the empty state is rendered and no agent card is
- AC-21 [event] (US3) WHEN a PR of the active repo is selected in the Configure run selector, the client shall show one card per enabled agent with its name, its description, its estimated duration and its estimated cost.
  Verify: test · unit — the selector lists the active repo's PRs as "#number · title", and after a pick each card shows name, description and "8.2s · $0.0600" or "—"
- AC-22 [event] (US3) WHEN the user clicks Select all on the Configure run page, the client shall check every enabled agent.
  Verify: test · unit — after Select all every card is checked and the button count equals the enabled agent count
- AC-23 [event] (US3) WHEN a multi-run started from the Configure run page is accepted by the server, the client shall open the results page of that multi-run.
  Verify: test · unit — after a successful start the router navigates to the results address of the returned multi-run id
- AC-24 [ubiquitous] (US3) The client shall show in the results header the PR number and title, the agent count, the Columns/Tabs switch, a "Configure run" link for this PR, the longest lane duration as total duration and the sum of the known lane costs as total cost, in the wording of the design mockup.
  Verify: test · unit — for lanes of 8.2s/$0.06, 7.4s/$0.05, 6.9s/$0.04, 7.1s/$0.05 the header shows "#482", the title, "4 agents", "8.2s total", "$0.2000", both mode options and a Configure run link with the PR id
- AC-25 [state] (US3) WHILE an agent run of the multi-run is in progress, the client shall show the status "running" in that agent's column header and tab.
  Verify: test · unit — a running lane renders the "running" status text in its header
- AC-26 [event] (US3) WHEN an agent run of the multi-run finishes, the client shall show that agent's final status, score, duration, cost and findings without a page reload.
  Verify: test · unit — with the runs query refetched to status done, the lane shows its score and its finding cards
- AC-27 [unwanted] (US3) IF an agent run of the multi-run ends failed or cancelled, THEN the client shall show that status and the stored error text in the agent's column header in place of the score.
  Verify: test · unit — a failed lane shows "failed" with its error text and no score ring, and a cancelled lane shows "cancelled"
- AC-28 [ubiquitous] (US4) The client shall show the results page in Columns mode by default, with one column per agent of the multi-run ordered by agent name, each with a header (agent name, score ring or "—", duration and cost), one card per finding (severity icon, severity text, title, file:line), and a footer with "View trace" and the finding count.
  Verify: test · unit — a 4-agent multi-run renders 4 columns in name order; a column with 3 findings shows 3 cards and "3 findings"; a null score shows "—"
- AC-29 [state] (US4) WHILE an agent run is done with zero findings, the client shall show "No findings." in its column.
  Verify: test · unit — a done lane with no findings renders the text
- AC-30 [event] (US4) WHEN the user selects Tabs mode, the client shall show one tab per agent with its name and score, and for the selected agent a summary card with score ring, review summary, "View trace", duration and cost.
  Verify: test · unit — switching to Tabs renders 4 tabs and the first agent's summary card
- AC-31 [event] (US4) WHEN the user expands a finding in Tabs mode, the client shall show it with the PR page's finding card, including category, file and line range, confidence, rationale, suggested fix, and Accept, Dismiss and Turn into eval case with their PR page behaviour.
  Verify: test · unit — an expanded finding with confidence 0.98 shows "98% conf", the suggested fix and the three actions; Accept calls the accept action for that finding id; no "Reply to author" is rendered
- AC-32 [ubiquitous] (US4) The client shall show a Learn action on each expanded finding of the results page, disabled, with the hint "Coming with Memory".
  Verify: test · unit — the Learn button is disabled and its hint text is present
- AC-33 [ubiquitous] (US5) The client shall put two findings of the multi-run's done agent runs in one group when they name the same file and their line ranges overlap with inclusive bounds, merging chains of such overlaps into one group.
  Verify: test · unit — findings at a.ts:10-12, a.ts:12-15 and a.ts:15-20 form one group; a.ts:30 forms its own; b.ts:10-12 forms its own
- AC-34 [ubiquitous] (US5) The client shall show below the results, in both modes, a "Where agents disagree" block with one row per group, headed by the file, the group's line range and the title of the group's highest-severity finding.
  Verify: test · unit — a group of a SUGGESTION and a WARNING finding is headed with the WARNING finding's title and "src/middleware/ratelimit.ts:28"
- AC-35 [ubiquitous] (US5) For an agent of the multi-run with findings in the group, the client shall show in its cell the agent name, the highest severity among those findings and that finding's title.
  Verify: test · unit — an agent with a SUGGESTION and a WARNING in one group shows "WARNING" and the WARNING finding's title
- AC-36 [ubiquitous] (US5) For an agent of the multi-run without a finding in the group, the client shall show in its cell "did not flag" with no reason text if its run is done, "did not run" if it failed or was cancelled, and "running" if it is in progress.
  Verify: test · unit — done, failed, cancelled and running agents without a finding render "did not flag", "did not run", "did not run" and "running"; no cell exists for an agent outside the multi-run
- AC-37 [ubiquitous] (US5) The client shall treat a group as a conflict when at least one done agent of the multi-run has no finding in it or when the severities of its findings differ.
  Verify: test · unit — {A flags, B done without finding} is a conflict, {A WARNING, B WARNING} is not, {A WARNING, B SUGGESTION} is, {A flags, B failed} is not
- AC-38 [event] (US5) WHEN the user turns on "Show only conflicts", the client shall hide every group that is not a conflict.
  Verify: test · unit — with 2 conflict groups and 1 agreement group the toggle leaves 2 rows; the toggle is off on first render
- AC-39 [state] (US5) WHILE "Show only conflicts" is on and no group is a conflict, the client shall show "No conflicts — the agents agree on every flagged location."
  Verify: test · unit — with only agreement groups and the toggle on, the text is rendered
- AC-40 [ubiquitous] (US3, US6) The server shall store each finished agent run of a multi-run as an ordinary review of that agent on the PR, carrying the agent id and the run id, so that the PR page shows it in its run history and findings.
  Verify: test · integration — after a multi-run, the PR's runs list and reviews list contain each lane's run and review with its agent id, agent name and run id
- AC-41 [ubiquitous] (US7) The client shall give each multi-run a results page address holding its multi-run id that shows the same multi-run after a reload or in a new tab.
  Verify: test · unit — rendering the results route with a multi-run id loads that multi-run's run ids and shows their columns
- AC-42 [unwanted] (US7) IF the multi-run id is unknown or belongs to another workspace, THEN the server shall respond 404.
  Verify: test · integration — a multi-run id of another workspace and a random id both return 404
- AC-43 [unwanted] (US7) IF the multi-run cannot be found, THEN the client shall show "Multi-agent run not found" with a link to the Configure run page.
  Verify: test · unit — with the read mocked to 404 the message and the link are rendered
- AC-44 [event] (US8) WHEN the user clicks "View trace" in a column footer or in a Tabs summary card for an agent run with status running, done, failed or cancelled, the client shall open the run trace drawer for that agent run.
  Verify: test · unit — View trace in Security's column opens the drawer titled "Agent run · Security" for Security's run id; a failed lane's View trace opens its failure log
- AC-45 [ubiquitous] (US8) The client shall use one run trace drawer implementation for both the PR page and the results page.
  Verify: inspection · review — a single drawer component in a shared client location is imported by both pages and no second drawer exists
- AC-46 [ubiquitous] (US8) The client shall show in the run trace drawer on the results page every section the PR page drawer shows: the Trace tab with Configuration, Stats, Prompt assembly, Tool calls, Raw output and Findings, the Live log tab, and Copy raw output.
  Verify: test · unit — for a done run with a stored trace the drawer renders each section heading, both tabs and the Copy raw output button
- AC-47 [state+event] (US8) WHILE the agent run is in progress, WHEN the user opens its trace, the client shall open the drawer on the Live log tab streaming that run's events, starting with the events emitted before the drawer opened.
  Verify: test · unit — with 5 events already emitted, the opened drawer shows the Live log tab with those 5 lines and then the next streamed line
- AC-48 [event] (US8) WHEN the agent run finishes while its drawer is open, the client shall mark the run as completed in the drawer and load its stored trace.
  Verify: test · unit — after the stream completes the subtitle reads "completed" and the trace sections render from the trace request
- AC-49 [unwanted] (US8) IF the agent run is not in progress and its trace is not stored yet, THEN the client shall show "No trace available yet." in the drawer's Trace tab.
  Verify: test · unit — with the trace request returning 404 for a done run, the Trace tab renders the text and no error
- AC-50 [ubiquitous] (US8) The client shall keep the run id of the open drawer in the results page address, so that a reload reopens the drawer on that run.
  Verify: test · unit — rendering the results page from an address with `?trace=<runId>` shows the drawer for that run

- AC-51 [event] (US7) WHEN the user opens the Multi-Agent Review page, the client shall list the multi-runs of the active repo, newest first, each with the PR number and title, the agent count, its status and its start time.
  Verify: test · unit — with two multi-runs of the active repo the list shows both, the newer one first, each with "#number · title", "N agents", a status label and a time
- AC-52 [ubiquitous] (US7) The client shall show a multi-run's status in the list as "running" while at least one of its agent runs is in progress, as "N failed" when it has finished with failed or cancelled agent runs, and as "done" otherwise.
  Verify: test · unit — rows with a running lane, with one failed lane and with all lanes done show "running", "1 failed" and "done"
- AC-53 [event] (US7) WHEN the user clicks a multi-run in the list, the client shall open that multi-run's results page.
  Verify: test · unit — clicking a row navigates to `/multi-agent/<id>`
- AC-54 [ubiquitous] (US7) The client shall show on the recent multi-runs page a "New multi-agent run" button that opens the Configure run page.
  Verify: test · unit — the button links to the Configure run page address
- AC-55 [state] (US7) WHILE the active repo has no multi-run, the client shall show on the recent multi-runs page the empty state "No multi-agent runs yet" with the "New multi-agent run" button.
  Verify: test · unit — an empty list renders the empty state text and the button
- AC-56 [unwanted] (US7) IF the multi-run list request names a repo outside the caller's workspace, THEN the server shall return an empty list.
  Verify: test · integration — listing with a repo id of a second workspace returns `[]`, and listing with the own repo id returns its multi-runs newest first, at most 20

## Edge cases
- EC-1 One agent run fails while the others finish → AC-16, AC-27
- EC-2 A lane is cancelled through the existing per-run cancel on the PR page → AC-27, AC-36
- EC-3 The page is reloaded or the browser closed while lanes run: the runs continue on the server, and the page shows them again from its address → AC-41, AC-25
- EC-4 The server restarts while lanes run: the existing boot reaper marks them failed, and the page shows them as failed → AC-27
- EC-5 An agent has no done run → AC-12
- EC-6 Past runs or finished lanes with unknown cost → AC-11, AC-12, AC-24
- EC-7 The agent's model changed since its past runs: the estimate still uses its last 10 done runs (accepted inaccuracy) → AC-10
- EC-8 No agent is checked → AC-5, AC-17
- EC-9 A multi-run of one agent: allowed, each group has one cell and is never a conflict → AC-6, AC-37
- EC-10 A disabled agent → AC-1, AC-17
- EC-11 An agent or PR of another workspace, or an unknown id → AC-17
- EC-12 Two multi-runs on the same PR at once: each is separate, and the PR page's latest-review-per-agent views take the one that finished last → AC-14, AC-40
- EC-13 A re-run creates a new multi-run, and older multi-runs stay readable at their own address → AC-41
- EC-14 The sidebar item is active on every Multi-Agent Review page → AC-19
- EC-15 Overlap chains (A overlaps B, B overlaps C, A does not overlap C) form one group → AC-33
- EC-16 Full-file finding kinds (secret leak, lethal trifecta, phantom, hook) are grouped by their line range like other findings → AC-33
- EC-17 One agent has two findings in the same group → AC-35
- EC-18 Agent-less reviews are never part of a multi-run → AC-14
- EC-19 The PR is merged → AC-9
- EC-20 With no concurrency cap, a provider rate limit (429) fails individual lanes; accepted risk → AC-15, AC-27
- EC-21 The PR diff cannot be loaded: the existing executor marks every lane failed with the diff error → AC-27
- EC-22 Long agent names and file paths, and more columns than fit the page width → OQ-3
- EC-23 The trace is opened while the lane is still running → AC-47
- EC-24 The lane has finished but its trace is not stored yet (the trace is saved after the run status) → AC-49
- EC-25 An agent of the multi-run is deleted later: its runs and reviews keep the stored agent name → AC-40
- EC-26 Two agents flag the same lines for different problems (right place, wrong claim) and land in one group → non-goal
- EC-27 An unknown multi-run address → AC-42, AC-43
- EC-28 The estimate request fails: every estimate shows as unknown → AC-12
- EC-29 Groups are shown while lanes still run, so they are incomplete until every lane ends → AC-36
- EC-30 The multi-run start request fails → AC-18
- EC-31 The stored agent set in this browser names agents that were deleted or disabled since → AC-2
- EC-32 An old client or the MCP server sends `agentId` or `all` without a list: no multi-run is created and the old behaviour holds (NFR-13) → AC-14

## Non-functional requirements
- NFR-1 [performance] The server shall start every agent run of a multi-run before the first of them finishes.
  Verify: test · unit — with a mock LLM that holds every call until released, all N calls of a 3-agent multi-run are pending at the same time
- NFR-2 [performance] The server shall compute the estimates of all agents of a workspace in one database query that reads at most 10 runs per agent.
  Verify: inspection · review — the estimate repository method issues a single query bounded to the last 10 done runs per agent
- NFR-3 [performance] The client shall refresh the runs of a multi-run at an interval of at most 3 s while at least one agent run of it is in progress.
  Verify: inspection · review — the runs query of the results page sets a refetch interval of at most 3 s, enabled only while a lane is running
- NFR-4 [cost] The server shall make zero LLM calls to compute estimates and to read a multi-run.
  Verify: test · integration — the mock LLM call count is unchanged after estimate and multi-run read requests
- NFR-5 [cost] The server shall make, per multi-run, only the LLM calls of one ordinary review run per selected agent.
  Verify: test · integration — a 3-agent multi-run makes the same mock LLM call count as 3 single-agent reviews of the same PR
- NFR-6 [security] The server shall check every PR id, agent id and multi-run id it receives against the caller's workspace and answer 404 for an object of another workspace.
  Verify: test · integration — each id type taken from a second workspace returns 404 on the review and multi-run routes
- NFR-7 [reliability] The client shall stop refreshing the runs of a multi-run once no agent run of it is in progress.
  Verify: test · unit — after every lane reaches a final status, no further runs request is made within 10 s
- NFR-8 [accessibility] The client shall convey run status, severity and conflict state with a text label in addition to colour.
  Verify: inspection · review — each status, severity and verdict cell renders a text label next to its colour or icon
- NFR-9 [accessibility] The client shall make every control of the Run Review menu, the Configure run page, the results page and the run trace drawer operable by keyboard with a visible focus and an accessible name.
  Verify: demonstration · manual — the full flow from menu to drawer is completed with the keyboard only
- NFR-10 [i18n] The client shall take every new user-visible string from next-intl messages and format every cost with the shared cost formatter.
  Verify: inspection · review — no hard-coded user-visible string in the new components, and cost values pass through the shared formatter
- NFR-11 [maintainability] The client shall compute the groups and conflicts in a pure function covered by unit tests, with no new API contract.
  Verify: inspection · review — the grouping is a side-effect-free function with its own test file, and no contract file changes for it
- NFR-12 [maintainability] DevDigest shall keep the server and client copies of the shared contracts byte-identical after the contract change.
  Verify: inspection · review — `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing
- NFR-13 [compatibility] The server shall keep the behaviour of review requests that carry `agentId` or `all` and no agent id list unchanged.
  Verify: test · integration — the existing review route tests and the MCP bridge test pass unchanged

## Interfaces
- `POST /pulls/:id/review` and `RunRequest` (`contracts/platform.ts`, both `vendor/shared` copies) — changed, additive:
  - `RunRequest` gains an optional `agentIds: string[]`;
  - with `agentIds` the server creates a multi-run (AC-14);
  - the response adds `multi_run_id` next to the existing `runs` list;
  - errors as in AC-17;
  - requests with `agentId` or `all` keep working unchanged (NFR-13).
- `agent_runs` table — changed through a new migration (the next number; existing migrations are immutable). It gains a
  nullable `multi_agent_run_id` with a foreign key to `multi_agent_runs`. No totals are stored; totals are computed at
  read time. Applying the migration needs the user's explicit approval.
- `multi_agent_runs` table — unchanged shape (`id`, `workspace_id`, `pr_id`, `ran_at`). It now gets one row per
  multi-run.
- `GET /multi-agent-runs?repoId=<id>` — new (D20) — returns at most 20 multi-runs of that repo in the caller's workspace,
  newest first, each `{ id, pr_id, repo_id, pr_number, pr_title, created_at, agent_count, running_count, failed_count }`
  (`failed_count` counts failed and cancelled lanes). No LLM call.
- `GET /multi-agent-runs/:id` — new — returns `{ id, pr_id, created_at, run_ids }`. 404 for an unknown id or an id of
  another workspace.
- `GET /agents/run-estimates` — new — returns, per agent of the workspace, the mean `duration_ms` and mean `cost_usd`
  over its last 10 `done` runs, each null when there is no data. No LLM call.
- `GET /pulls/:id/runs` (`RunSummary`: status, error, duration, cost, score) and `GET /pulls/:id/reviews` — unchanged.
  The results page reads them and keeps the multi-run's run ids. It refreshes the runs list while a lane is running.
- `GET /runs/:id/events` (per-run event stream with replay), `GET /runs/:id/trace`, `POST /runs/:id/cancel` —
  unchanged. They are used by the run trace drawer only.
- `POST /findings/:id/accept`, `POST /findings/:id/dismiss`, `POST /findings/:id/eval-case` — unchanged. They are
  reached through the existing finding card.
- Contracts `MultiAgentRun`, `AgentColumn`, `AgentColumnFinding`, `Conflict`, `ConflictTake` (`contracts/observability.ts`)
  — unchanged and still unused (D19).
- Run trace drawer (existing client UI `RunTraceDrawer`, opened through the `?trace=<runId>` address parameter; its
  `running` input selects live mode) — changed: it moves from the PR route to a shared client location and serves both
  pages (AC-45). The results page passes `running` for in-progress lanes (AC-47).
- Finding card (existing client UI of the PR page) — unchanged behaviour, reused in Tabs mode (AC-31).
- Client pages — new: the recent multi-runs page (`/multi-agent`, D20), the Configure run page (`/multi-agent/new`,
  accepts a PR id and a repo id in its address) and the results page (its address holds the multi-run id and `?trace=` only).
- Sidebar navigation — changed: adds the "Multi-Agent Review" item (`shell.nav.multi-agent`, existing string).
- PR page Run Review menu — changed: a multi-select agent picker replaces the "Run all / one agent" menu.
- i18n namespace `runs` — changed:
  - reuses `page.*`, `conflicts.*`, `column.*`, `tabs.*`, `drawer.*` and `trace.*`;
  - replaces `page.runAll` and `page.noRun`, which describe the older "run all" design;
  - adds strings for the picker, estimates, "did not run", "running", the not-found state and the Learn hint.
- `mcp/` — unchanged.

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| PR title and diff | GitHub via server | PR author | untrusted | Reach the LLM only through the existing review engine |
| LLM findings | review engine | LLM | untrusted | Shown in columns, tabs, groups and the drawer |
| Agent ids in the review request | client request body | caller | untrusted | |
| Multi-run id in the page address | browser address | user | untrusted | |
| Run id in the trace address | browser address | user | untrusted | |
| PR id in the Configure run address | browser address | user | untrusted | |
| Stored agent set in the browser | browser storage | user | untrusted | Used only to preselect checkboxes |
| Agent description | Agents page | user | untrusted | Shown on Configure run cards |
| Past agent run stats | DevDigest database | DevDigest | trusted | Durations and costs for estimates |
| Design: PR page agent picker | `specs/designs/multi-agent-review/01-pr-page-agent-picker-dropdown.png` | user | trusted (as a source) | |
| Design: Configure run, empty | `specs/designs/multi-agent-review/02-configure-run-empty.png` | user | trusted (as a source) | The enabled button with no PR is overridden by AC-5 |
| Design: Configure run, agents selected | `specs/designs/multi-agent-review/03-configure-run-agents-selected.png` | user | trusted (as a source) | |
| Design: results, Columns mode | `specs/designs/multi-agent-review/04-results-columns-mode.png` | user | trusted (as a source) | The disagreement sample data does not follow AC-33 and AC-36 (D16) |
| Design: results, Tabs mode | `specs/designs/multi-agent-review/05-results-tabs-detail-mode.png` | user | trusted (as a source) | "Reply to author" is excluded (D7) |
| Feature request and answers | user via coordinator | user | trusted | |
| Repo research reports | researcher subagents | DevDigest tooling | trusted (as a source) | Facts re-checked in code |

## Untrusted inputs
- PR title and diff — prompt injection (LLM01) — unchanged: each lane uses the existing review engine, which wraps
  untrusted content in marked data blocks and validates the output schema. The multi-run adds no new prompt.
- LLM findings — improper output handling and XSS (LLM05):
  - findings are shown through the existing finding card, which renders the rationale as sanitised markdown (AC-31);
  - group titles and cell titles are plain text (AC-34, AC-35);
  - grounding stays mandatory per lane (existing engine).
- Agent ids in the review request — spoofed identifiers and malformed payloads — see AC-17 and NFR-6.
- Multi-run id in the page address — spoofed identifier — see AC-42 and AC-43.
- Run id in the trace address — spoofed identifier — the existing trace and event routes check the workspace. An
  unknown id shows "No trace available yet." (AC-49).
- PR id in the Configure run address — spoofed identifier — the selector offers only the active repo's PRs (AC-21),
  and the server checks the PR (AC-17).
- Stored agent set in the browser — tampered or stale ids — only ids of enabled agents in the current list are
  preselected (AC-2), and the server validates every id it receives (AC-17).
- Agent description — XSS through rendered content — shown as plain text on the Configure run card (AC-21).
- Unbounded consumption (LLM10) from parallel paid runs:
  - each start needs an explicit click (AC-6, AC-23);
  - the existing rate limit of the review route applies;
  - a cost estimate is shown before the start (AC-13);
  - there is no concurrency or cost cap (D1).

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9 | EC-8, EC-9, EC-10, EC-19, EC-31 | test (unit) |
| US2 | AC-10, AC-11, AC-12, AC-13 | EC-5, EC-6, EC-7, EC-28 | test (unit, integration) |
| US3 | AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-40 | EC-1, EC-2, EC-3, EC-4, EC-8, EC-10, EC-11, EC-12, EC-14, EC-18, EC-20, EC-21, EC-30, EC-32 | test (unit, integration) |
| US4 | AC-28, AC-29, AC-30, AC-31, AC-32 | EC-22 | test (unit) |
| US5 | AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39 | EC-9, EC-15, EC-16, EC-17, EC-26, EC-29 | test (unit) |
| US6 | AC-40 | EC-25 | test (integration) |
| US7 | AC-41, AC-42, AC-43, AC-51, AC-52, AC-53, AC-54, AC-55, AC-56 | EC-3, EC-13, EC-27 | test (unit, integration) |
| US8 | AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50 | EC-23, EC-24 | test (unit), inspection |
| NFR-1 | NFR-1 | EC-20 | test |
| NFR-2 | NFR-2 | — | inspection |
| NFR-3 | NFR-3 | — | inspection |
| NFR-4 | NFR-4 | — | test (integration) |
| NFR-5 | NFR-5 | — | test (integration) |
| NFR-6 | NFR-6 | EC-11 | test (integration) |
| NFR-7 | NFR-7 | — | test (unit) |
| NFR-8 | NFR-8 | — | inspection |
| NFR-9 | NFR-9 | — | demonstration |
| NFR-10 | NFR-10 | EC-6 | inspection |
| NFR-11 | NFR-11 | — | inspection |
| NFR-12 | NFR-12 | — | inspection |
| NFR-13 | NFR-13 | EC-32 | test (integration) |

## Decisions
- D1 Q1 Parallel execution → b) every chosen agent of a multi-run starts at once with no concurrency cap; per-agent
  failure isolation is kept. Provider rate limits (429) that fail individual lanes are an accepted risk (EC-20). At
  discovery the executor ran agents sequentially (`executeRuns` loop). The user's direction for the plan is to run the
  jobs with `Promise.allSettled` — user, 2026-12-18
- D2 Q2 Grouping rule → a) location only: same file plus overlapping line ranges (inclusive), with chains merged.
  Deterministic, no LLM. It follows the eval overlap rule of SPEC-03, which has no substance part. "Right place, wrong
  claim" is a stated limitation (EC-26) — user, 2026-12-18
- D3 Q3 Disagreement cells → a) cells only for agents in this multi-run. A done agent without a finding shows "did not
  flag" with no reason text; failed or cancelled shows "did not run". Conflict means at least one done agent did not
  flag the group, or the severities differ. The toggle hides full-agreement groups. The mockup's Architecture cell
  (an agent not in the run) and its reason texts are not built — user, 2026-12-18
- D4 Q4 Estimate → a), as revised by D18: the mean duration and mean cost of the last 10 done runs over every PR. The
  total is the longest duration and the sum of costs. No data shows "—" — user, 2026-12-18
- D5 Q5 Picker launch → a) every launch from the PR page menu (one agent or more) creates a multi-run. The user stays on
  the PR page with an "Open multi-agent view" link — user, 2026-12-18
- D6 Q6 Agent card text on Configure run → a) the agent's description — user, 2026-12-18
- D7 Q7 Learn and Reply to author → a) Learn is shown disabled with a "Coming with Memory" hint; Reply to author is
  left out — user, 2026-12-18
- D8 UX1 Preselect the last chosen agents, else every enabled agent → accepted. Revised: the last set is kept in this
  browser (the user's direction for the plan: localStorage), with no server query (AC-2) — user, 2026-12-18
- D9 UX2 "Configure agents…" opens Configure run with the PR prefilled → accepted (AC-8) — user, 2026-12-18
- D10 UX3 "Cancel all" on the results page → rejected; non-goal — user, 2026-12-18
- D11 UX4 Clicking an agent cell opens that agent's tab with the finding expanded → first accepted, then dropped in
  the simplification; non-goal — user, 2026-12-18
- D12 UX5 Past runs list → first rejected, then reversed by D20 — user, 2026-12-18
- D13 UX6 Reword the header copy ("fan-out via worktrees") → rejected; the design's wording is kept (AC-24). Note:
  lanes run in-process on the stored diff, not in worktrees, so the copy does not describe the mechanism — user,
  2026-12-18
- D14 UX7 Notice with "Open multi-agent view" after a PR page launch → accepted (AC-7) — user, 2026-12-18
- D15 Additional user requirement: view each agent's logs and trace from the results page through the existing run
  trace drawer, with all its sections and its live log, and no second drawer (AC-44 to AC-50). The drawer moves to a
  shared client location; the user's direction for the plan is `client/src/components/run-trace/`. The mockups do not
  show the drawer open, so its look is the existing one — user, 2026-12-18
- D16 Design gaps resolved:
  - The Configure run button is disabled without a PR (G1, AC-5).
  - The group title is the highest-severity finding's title (G5, AC-34).
  - The mockup's Security "did not flag" at ratelimit.ts:52 contradicts Security's own finding at that line; under D2
    those findings form one group (G4).
  - The missing states are specified: running, failed or cancelled, empty, not found (G8: AC-20, AC-25, AC-27, AC-29,
    AC-39, AC-43).
  - The PR picker menu shows duration only, as in the design (G7, AC-1).
  - A null score shows "—" (G13, AC-28).
  — spec-creator, 2026-12-18
- D17 Draft core from discovery → accepted. US7 is narrowed to reopening after a reload or through the results address
  — user, 2026-12-18
- D18 Simplification (revision 2 of this draft):
  - A multi-run is a group id on ordinary agent runs, with no stored totals.
  - The existing review route is extended instead of a new start route.
  - The read route returns run ids only, and the client reuses the runs and reviews lists.
  - Lane status comes from polling, not a per-lane event stream.
  - Grouping and conflicts are a client-side pure function.
  - Removed: the current-model filter on estimates, "estimate covers N of M agents", the partial-cost label, the page
    address for mode, tab and expanded finding, the group-cell-to-tab link, and server-side preselection.
  - Restart reaper, deleted agent and diff-load failure are existing behaviour and appear only as edge cases (EC-4,
    EC-21, EC-25).
  - IDs were renumbered at the user's request while the spec is still a draft.
  — user, 2026-12-18
- D19 The unused contracts `MultiAgentRun`, `AgentColumn`, `AgentColumnFinding`, `Conflict`, `ConflictTake` stay
  untouched. A later cleanup can remove or reshape them — user, 2026-12-18
- D20 After the first implementation the user found that a multi-run could not be reached again from the UI. The
  Multi-Agent Review entry page becomes a list of the active repo's recent multi-runs (AC-51 to AC-56) with a "New
  multi-agent run" button; Configure run moves to `/multi-agent/new`. Reverses D12 — user, 2026-12-18

## Open questions
- OQ-1 Order of columns, tabs and group cells — status: assumed: by agent name
- OQ-2 Order of the groups in the "Where agents disagree" block — status: assumed: by highest severity, then file path, then first line
- OQ-3 Long agent names, file paths, and more columns than fit the page width — status: assumed: truncate with the full text on hover, and the column row scrolls horizontally
- OQ-4 Whether the drawer refreshes by itself when a missing trace becomes available — status: assumed: no; reopening the drawer loads it (AC-49)
- OQ-5 Tie-break for the group title when two findings share the highest severity — status: assumed: the finding of the agent that comes first by name
- OQ-6 Polling interval for lane status — status: assumed: at most 3 s (NFR-3)
