# Spec: PR Brief on the PR Overview tab
Spec ID: SPEC-02
Status: approved
Supersedes: none
Modules: server, client, reviewer-core
Milestone: M5
Related: SPEC-01 (specs/SPEC-01-project-context.md), specs/plans/m3-intent-layer.md, specs/plans/m4-smart-diff.md, specs/designs/pr-brief/README.md
Approved: 2026-12-05

## Problem and user
A reviewer often opens someone else's pull request "cold": they do not know why the change exists, what in it is
risky, or which file to start with. DevDigest already answers parts of this in separate places: the Intent layer
explains the purpose, Smart Diff orders files by role, and the repo-intel blast-radius read lists the code that
depends on the change. Nothing brings these together, and nothing says where the risk is or where to start reading.
With this feature, the Overview tab gets one PR Brief card. A user-triggered generation makes exactly one LLM call
over precomputed facts only (never the diff code). It writes a summary, Risk areas tied to real files, and an
ordered Review focus list of `file:line — reason` items that open the exact line in Files changed. The brief is
cached per PR and head commit, marked stale after new commits, and lists the inputs it used and the ones that were
missing.

## Goals / Non-goals
### Goals
- G1 A reviewer sees, on the Overview tab, a brief with a summary, Intent, Blast radius, Risk areas and Review focus.
- G2 Each generation makes exactly one structured call to the `risk_brief` model, over precomputed facts only, within
  an 8,000-token input budget.
- G3 Every file in Risk areas and Review focus is a file of the PR or of its blast-radius map. No invented paths.
- G4 Each Review focus item, and each risk file reference, opens Files changed at the exact file and line.
- G5 The brief is cached per PR with the head SHA it was generated for. Reading it costs no LLM call. New commits
  mark it stale, and a refresh regenerates it.
- G6 The brief states which inputs it used, truncated or could not get.
- G7 The feature is delivered through the SDD pipeline, with the process artefacts below.

### Process and delivery
Definition of Done items about the process. They are verified by inspection of the repository and the feature
pull request, and are written as AC-73 to AC-79 (US7):
- PD-1 Open feature PR whose description explains the implementation → AC-73
- PD-2 Demo video linked in the PR description → AC-74
- PD-3 Spec and plan produced by `spec-creator` and `implementation-planner` are in the PR → AC-75
- PD-4 Spec and plan committed before the first feature-code commit → AC-76
- PD-5 Cross-model plan review note (which model, what it found) in the PR description → AC-77
- PD-6 Final `plan-verifier` report attached to the PR, with no open requirements → AC-78
- PD-7 `workflow-retro` result and cost report of the run attached to the PR → AC-79

### Non-goals
- The "Prior PRs touching these files" row (`history`). It belongs to L04 P3.
- Sending diff hunk bodies (code lines) to the model.
- Generating the brief automatically when a PR is opened, imported or synced.
- Running intent detection or a review as part of brief generation.
- Building the full L04 Blast Radius route and card (tree/graph, endpoints, crons). The brief shows a compact block
  from its own stored data.
- An MCP tool for the brief.
- Redacting secrets from inputs before they are sent to the LLM provider.
- Editing the brief by hand.
- Changing the registry default model of `risk_brief`.
- Picking specific agents or documents for the brief's project context.
- New behaviour on PR deletion. The brief is removed with the PR by the existing cascade.

## Glossary
- **Brief** — the stored PR Brief of one pull request: model-written summary, risks and review focus, plus the facts
  and metadata it was generated from.
- **Generation** — one user-triggered request that builds the input, calls the model once and stores a new brief.
- **Agent** — a reviewer agent in the DevDigest product, never a Claude Code subagent.
- **Plan verifier** — in this spec, the `plan-verifier` Claude Code subagent, not the M6 product feature.
- **PR files** — the changed files of the pull request as stored by DevDigest (renamed files under their new path).
- **Blast files** — the caller files in the blast-radius result for the PR's changed files.
- **Brief files** — PR files together with blast files.
- **Hunk range** — the new-side start line and line count of one diff hunk, taken from the hunk header only.
- **Risk reference** — one entry of a risk's `file_refs`: `path`, `path:line`, or `path:start-end`.
- **Focus item** — one Review focus entry: file, line and reason.
- **Input inventory** — the recorded list of brief inputs, each with kind, reference, status (`used`, `truncated`,
  `stale`, `degraded`, `missing`), reason and token count.
- **Stale brief** — a brief whose stored head SHA differs from the PR's current head SHA.
- **Completed review** — a stored review of the PR from an agent run that finished with status done.
- **Token** — one token as counted by the server tokenizer.

## User stories
- US1 As a reviewer, I want to generate a PR brief from the Overview tab, so that I understand what the PR does and why before reading the diff.
- US2 As a reviewer, I want risk areas tied to real files, so that I know what could break and where.
- US3 As a reviewer, I want an ordered review-focus list that opens the exact line in Files changed, so that I start reading in the right place.
- US4 As a reviewer, I want the brief cached and marked stale after new commits, with a refresh, so that I do not pay for the same brief twice and do not trust an outdated one.
- US5 As a reviewer, I want to see which inputs the brief used, truncated or missed, so that I can judge how far to trust it.
- US6 As a reviewer, I want the newest review's verdict and PR score next to the brief summary, so that I see the state of the PR at a glance.
- US7 As a course assessor, I want the feature delivered with its spec, plan, verification report and process notes, so that I can check the spec-driven process was followed.

## Acceptance criteria (EARS)
- AC-1 [event] (US1) WHEN the client requests the brief of a PR that has no stored brief, the server shall respond with status 200 and no brief.
  Verify: test · integration — `GET /pulls/:id/brief` on a PR without a brief returns 200 with `brief: null`
- AC-2 [event] (US1, US4, NFR-1) WHEN the client requests the brief of a PR that has a stored brief, the server shall return the stored brief without calling the LLM.
  Verify: test · integration — after one generation, `GET /pulls/:id/brief` returns the stored brief and `MockLLMProvider.calls` does not grow
- AC-3 [event] (US1) WHEN the user requests a generation, the server shall call the model that the workspace's `risk_brief` feature setting resolves to.
  Verify: test · integration — with the workspace override `risk_brief = openai/gpt-x`, the recorded call uses model `gpt-x`; after changing the override, the next generation uses the new model
- AC-4 [event] (US1, NFR-1) WHEN the user requests a generation, the server shall make exactly one `completeStructured` invocation.
  Verify: test · integration — one `POST /pulls/:id/brief` adds exactly one `completeStructured` entry to `MockLLMProvider.calls`
- AC-5 [event] (US1, US4) WHEN a generation completes, the server shall store the brief for the PR together with the PR head SHA it was generated for, replacing the previous brief.
  Verify: test · integration — two successive generations leave one stored brief whose head SHA equals the PR's head SHA and whose content is the second result
- AC-6 [event] (US1) WHEN a generation completes, the server shall respond with the newly stored brief.
  Verify: test · integration — the `POST` response body equals the following `GET` response's brief
- AC-7 [ubiquitous] (US1, NFR-3) The server shall validate the model output against the brief output contract `{ summary, risks[], review_focus[{ file, line, reason }] }` before storing the brief.
  Verify: test · integration — a mock fixture missing `summary` fails the generation and nothing is stored
- AC-8 [ubiquitous] (US5) The server shall build the model input only from the PR title, the PR description, the stored intent, the blast-radius summary and blast files, the per-file diff stats, the linked issue text and the project-context documents.
  Verify: test · unit — the assembled user message for a fixture holds exactly these input blocks and no other source
- AC-9 [ubiquitous] (US5, NFR-2) The server shall send no diff hunk body line to the model.
  Verify: test · integration — for a fixture PR whose patch holds the marker line `+const SECRET_MARKER = 1`, the recorded prompt does not contain `SECRET_MARKER`
- AC-10 [ubiquitous] (US5) The server shall describe each PR file in the model input with its path, additions, deletions, smart-diff role and hunk ranges.
  Verify: test · unit — the input for a two-file fixture lists both paths with `+N -M`, their roles and `@@ +start,count` ranges
- AC-11 [ubiquitous] (US5) The server shall take the project-context documents from the attachments of every enabled agent of the workspace and of those agents' effective skills, each path once, in agent creation order.
  Verify: test · integration — two enabled agents sharing one path and one disabled agent produce the shared path once and no document of the disabled agent
- AC-12 [ubiquitous] (US5) The server shall gather linked issues with the same rules and caps as intent detection, GitHub closing references first, then issue references in the PR title and description.
  Verify: test · integration — with a mocked GitHub client returning one closing issue and a body reference `#7`, both issue texts appear in the input in that order
- AC-13 [unwanted] (US5, NFR-2) IF the assembled model input exceeds 8,000 tokens, THEN the server shall remove input parts in this order until the input fits: project-context documents from the last one backwards, the linked issue text, the PR description, the blast-file list, and finally the per-file list, replaced by role-group totals.
  Verify: test · unit — an oversized fixture loses documents first, keeps the PR title, intent summary and diff totals, and the tokenizer count of the result is at most 8,000
- AC-14 [ubiquitous] (US5) The server shall record in the brief the input inventory of the generation.
  Verify: test · integration — a stored brief lists every input with kind, reference, status, reason and token count, including truncated and missing ones
- AC-15 [unwanted] (US5) IF the PR has no stored intent, THEN the server shall generate the brief without intent and record intent as missing in the input inventory.
  Verify: test · integration — a PR without intent yields a stored brief whose inventory has intent with status `missing`
- AC-16 [unwanted] (US5) IF the stored intent was classified for a head SHA other than the PR's current head SHA, THEN the server shall pass the intent to the model labelled as stale and record it with status `stale`.
  Verify: test · integration — a stale intent appears in the prompt with a stale label and in the inventory with status `stale`
- AC-17 [unwanted] (US5) IF the blast radius cannot be computed for the PR, THEN the server shall record blast radius as missing with the reason in the input inventory.
  Verify: test · integration — a repo with no index and no clone yields blast radius `missing` with a reason, and the brief is still stored
- AC-18 [unwanted] (US5) IF a linked issue cannot be fetched, THEN the server shall record that issue as missing with the reason in the input inventory.
  Verify: test · integration — a mocked 404 issue and an unconfigured GitHub client each record the issue as missing with reasons `not found or no access` and `GitHub not configured`
- AC-19 [unwanted] (US5) IF an attached project-context document is absent from the clone, not readable, or the repo has no clone, THEN the server shall skip that document and record it as missing with the reason.
  Verify: test · integration — one missing and one present attachment produce one document in the prompt and one `missing` inventory entry
- AC-20 [ubiquitous] (US5, NFR-3) The review engine shall place each untrusted input of the brief prompt in its own untrusted data block, separate from the instructions.
  Verify: test · unit — the assembled messages wrap PR title, description, issue text, documents, intent and blast data each in an `<untrusted …>` block, and the system message holds none of their text
- AC-21 [ubiquitous] (US2) The server shall remove from each risk every risk reference whose path is not one of the brief files.
  Verify: test · integration — a mock output with refs `src/a.ts:3` (PR file) and `src/ghost.ts` (unknown) stores only `src/a.ts:3`
- AC-22 [unwanted] (US2) IF a risk has no risk reference left after validation, THEN the server shall drop that risk.
  Verify: test · integration — a mock risk whose only ref is `src/ghost.ts` is absent from the stored brief
- AC-23 [ubiquitous] (US3) The server shall drop each focus item whose file is not one of the brief files.
  Verify: test · integration — a focus item on `src/ghost.ts` is absent from the stored brief
- AC-24 [unwanted] (US3) IF a focus item names a PR file that has diff hunks and its line lies outside every hunk range of that file, THEN the server shall drop that focus item.
  Verify: test · integration — for a file with range `+10,5`, items at lines 12 and 40 store only line 12
- AC-25 [ubiquitous] (US3) The server shall keep only the first of two or more focus items that share the same file and line.
  Verify: test · unit — two items on `src/a.ts:12` with different reasons are stored as one, with the first reason
- AC-26 [ubiquitous] (US2, US3) The server shall store at most 8 risks and at most 8 focus items per brief, in the model's order.
  Verify: test · unit — a mock output with 10 valid risks and 10 valid focus items stores the first 8 of each
- AC-27 [unwanted] (US1, NFR-8) IF the model call fails or its output still fails the brief output contract after the allowed attempts, THEN the server shall respond with status 502 and a message that names the brief model call.
  Verify: test · integration — a schema-failing mock fixture returns 502 with that message
- AC-28 [unwanted] (US1) IF no API key is configured for the provider of the `risk_brief` model, THEN the server shall respond with an error whose message names Settings.
  Verify: test · integration — a workspace without a key for the resolved provider gets the configuration error, and no LLM call is recorded
- AC-29 [unwanted] (US1) IF the PR has no changed files, THEN the server shall refuse the generation with status 422 without calling the LLM.
  Verify: test · integration — a PR with zero files returns 422 and `MockLLMProvider.calls` stays empty
- AC-30 [unwanted] (US1) IF a brief request names a PR outside the caller's workspace, THEN the server shall respond with status 404.
  Verify: test · integration — `GET` and `POST /pulls/:id/brief` with another workspace's PR id both return 404
- AC-31 [unwanted] (US1, NFR-9) IF the stored brief does not match the current brief contract, THEN the server shall respond to the brief read request with no brief.
  Verify: test · integration — a hand-inserted `pr_brief` row with an old shape returns 200 with `brief: null`
- AC-32 [unwanted] (US1) IF one client sends more than 10 generation requests within 1 minute, THEN the server shall respond to the extra requests with status 429.
  Verify: inspection · review — the generation route declares a per-route rate limit of 10 per minute, as the intent detection route does
- AC-33 [ubiquitous] (US4) The server shall return with each stored brief a stale flag that is true exactly when the brief's head SHA differs from the PR's current head SHA.
  Verify: test · integration — after updating the PR head SHA in the DB, `GET` returns `stale: true`; before, `stale: false`
- AC-34 [event] (US1, NFR-4) WHEN a generation request ends, the server shall write one log line with the call name `risk_brief`, provider, model, attempts, estimated input tokens, tokens in and out, cost, and the input inventory without input text.
  Verify: test · integration — a captured logger holds exactly one `risk_brief` line per request with those fields and without the PR description text
- AC-35 [event] (US1) WHEN a generation completes, the server shall store in the brief its provider, model, attempts, tokens in and out, cost and generation time.
  Verify: test · integration — the stored brief holds the mock's model, token counts, cost and `attempts: 1`
- AC-36 [ubiquitous] (US1) DevDigest shall define `summary` and `review_focus` items with `file`, `line` and `reason` in the `PrBrief` contract, identically in the server and client contract copies.
  Verify: inspection · review — both `brief.ts` copies hold the fields, and `diff -r` of the two `vendor/shared` folders is empty
- AC-37 [ubiquitous] (US1) The client shall show a "PR Brief" section at the top of the Overview tab.
  Verify: test · unit — the Overview tab renders the PR Brief heading above the PR description
- AC-38 [state] (US1) WHILE the PR has no stored brief, the client shall show a Generate brief button in the PR Brief section.
  Verify: test · unit — a mocked `brief: null` renders the Generate brief button, for an open PR and for a merged PR
- AC-39 [state] (US1) WHILE the PR has no stored brief, the client shall show next to the Generate brief button the model name configured for Risk Brief.
  Verify: test · unit — with mocked feature-model settings `risk_brief = gpt-4.1`, the empty state shows `gpt-4.1`
- AC-40 [state] (US1) WHILE a generation is in progress, the client shall show a skeleton in place of the brief content.
  Verify: test · unit — a pending generation renders the skeleton and no summary text
- AC-41 [state] (US1) WHILE a generation is in progress, the client shall disable the Generate brief and refresh buttons.
  Verify: test · unit — during a pending mutation both buttons are disabled, and a second click sends no second request
- AC-42 [event] (US1) WHEN a generation succeeds, the client shall show the new brief without a page reload.
  Verify: test · unit — after the mocked `POST` resolves, the summary of the response is rendered
- AC-43 [unwanted] (US1) IF a generation request fails, THEN the client shall show the server's error message with a Retry button while keeping the previously shown brief.
  Verify: test · unit — a mocked 502 on refresh renders the message and Retry, and the previous summary stays visible
- AC-44 [unwanted] (US1) IF loading the brief fails, THEN the client shall show a load error with a Retry button.
  Verify: test · unit — a mocked 500 on `GET` renders the error, and Retry sends the `GET` again
- AC-45 [event] (US4) WHEN the PR page loads and a stored brief exists, the client shall show the stored brief without sending a generation request.
  Verify: test · unit — a mocked `GET` returning a brief renders it, and no `POST` is sent
- AC-46 [event] (US4) WHEN the user clicks the refresh button of the brief, the client shall send a generation request.
  Verify: test · unit — clicking refresh sends one `POST /pulls/:id/brief`
- AC-47 [unwanted] (US4) IF the stored brief is stale, THEN the client shall show a stale badge with the short head SHA the brief was generated for.
  Verify: test · unit — a mocked brief with `stale: true` and head SHA `abc1234def` renders the badge with `abc1234`
- AC-48 [ubiquitous] (US1) The client shall show the brief summary at the top of the PR Brief section.
  Verify: test · unit — the summary text of a mocked brief renders before the Intent block
- AC-49 [ubiquitous] (US1) The client shall show the Intent block and the Blast radius block side by side in one row below the brief summary.
  Verify: test · unit — both blocks render inside one row container below the summary
- AC-50 [ubiquitous] (US1) The client shall show in the Blast radius block the brief's blast-radius summary and its blast files as `file:line` entries.
  Verify: test · unit — a mocked blast section with 2 callers renders the summary and both `file:line` entries
- AC-51 [unwanted] (US5) IF the brief records blast radius as missing, THEN the client shall show in the Blast radius block that blast radius is unavailable, with the recorded reason.
  Verify: test · unit — a mocked inventory with blast `missing` and reason `repository is not indexed` renders that reason
- AC-52 [unwanted] (US5) IF at least one input of the brief is recorded as missing, THEN the client shall show above the summary a notice that names each missing input.
  Verify: test · unit — a mocked inventory with intent and blast radius missing renders a notice naming both
- AC-53 [ubiquitous] (US5) The client shall show a collapsible "Inputs used" list with each inventory entry's kind, reference, status and reason.
  Verify: test · unit — expanding the list renders one row per mocked inventory entry with its status text
- AC-54 [ubiquitous] (US2) The client shall show the brief's Risk areas below the Intent block in the same column.
  Verify: test · unit — the Risk areas list renders inside the Intent column after the Intent block
- AC-55 [state] (US2) WHILE the PR has a stored brief, the client shall hide the intent's own risk-area chips.
  Verify: test · unit — with a stored brief the intent chips are absent, and without one they render
- AC-56 [ubiquitous] (US2, NFR-6) The client shall show each risk with its title, a severity icon coloured by severity together with the severity name as text, and its risk references.
  Verify: test · unit — a `high` risk renders its title, the icon, the text `high` and `src/a.ts:12-18`
- AC-57 [event] (US2) WHEN the user expands a risk, the client shall show the risk's explanation.
  Verify: test · unit — the explanation is hidden until the risk's expand control is activated
- AC-58 [event] (US2) WHEN the user clicks a risk reference, the client shall open the Files changed tab at that file, at the reference's first line when the reference has a line.
  Verify: test · unit — clicking `src/a.ts:12-18` navigates to `?tab=diff&file=src%2Fa.ts&line=12`
- AC-59 [unwanted] (US2) IF the brief has no risks, THEN the client shall show the message "No notable risks flagged." in Risk areas.
  Verify: test · unit — a mocked brief with `risks: []` renders the message
- AC-60 [ubiquitous] (US3) The client shall show the Review focus list under the heading "Review focus — read these first" with the item count and each item as `file:line — reason`, in stored order.
  Verify: test · unit — four mocked items render in order with the count 4
- AC-61 [unwanted] (US3) IF the brief has no focus items, THEN the client shall show a message that there are no review focus items.
  Verify: test · unit — a mocked brief with `review_focus: []` renders the message
- AC-62 [event] (US3) WHEN the user activates a focus item, the client shall open the Files changed tab with the item's file and line in the URL as `?tab=diff&file=<path>&line=<n>`.
  Verify: test · unit — clicking `src/config.ts:12` and pressing Enter on it both navigate to `?tab=diff&file=src%2Fconfig.ts&line=12`
- AC-63 [event] (US3) WHEN the Files changed tab opens with a file in the URL, the client shall expand that file's role group and file card.
  Verify: test · unit — a deep link to a 300-line file in the collapsed boilerplate group renders its expanded diff
- AC-64 [event] (US3) WHEN the Files changed tab opens with a file and a line in the URL, the client shall scroll that line of the file into view.
  Verify: test · unit — `scrollIntoView` is called on the element of new-side line 12 of `src/config.ts`
- AC-65 [event] (US3) WHEN the Files changed tab opens with a file in the URL, the client shall highlight that file card and its target line.
  Verify: test · unit — the target card and line carry the highlight marker, other cards do not
- AC-66 [unwanted] (US2, US3) IF the linked file has no diff shown in this PR, THEN the client shall show the message "File not in this PR's diff".
  Verify: test · unit — a deep link to a blast file outside the PR, and one to a PR file with no patch, each render the message
- AC-67 [unwanted] (US3) IF the linked line is not part of the file's shown diff, THEN the client shall scroll to the file header and show a notice that the line is not in this diff.
  Verify: test · unit — a deep link to line 999 of a shown file scrolls to its header and renders the notice
- AC-68 [state] (US6) WHILE the PR has at least one completed review, the client shall show the verdict banner with the newest completed review's verdict, finding count, blocker count and PR score, and the brief summary as its text.
  Verify: test · unit — with two mocked reviews, the banner shows the newer one's verdict and score and the brief's summary
- AC-69 [unwanted] (US6) IF the PR has no completed review, THEN the client shall show the brief summary without a verdict banner.
  Verify: test · unit — with no mocked reviews, the summary renders and no verdict or score does
- AC-70 [ubiquitous] (US1) The client shall show in the brief footer the brief's model, tokens in and out, cost, generation time and short head SHA.
  Verify: test · unit — a mocked brief renders `gpt-4.1`, `8.2K→1.3K`, `$0.014` and the short SHA
- AC-71 [unwanted] (US1) IF the brief's cost is unknown, THEN the client shall show "—" in place of the cost.
  Verify: test · unit — a mocked brief with `cost_usd: null` renders `—` and no `$0.00`
- AC-72 [ubiquitous] (US1, NFR-3) The client shall render the brief summary, risk titles, risk explanations and focus reasons as plain text.
  Verify: test · unit — a summary holding `<img src=x onerror=alert(1)>` and `**bold**` renders both literally and creates no img element
- AC-73 [ubiquitous] (US7) DevDigest shall receive this feature through an open pull request whose description explains the implementation.
  Verify: inspection · review — the feature PR is open and its description has an implementation section
- AC-74 [ubiquitous] (US7) DevDigest shall have a demo video of the feature linked in the feature pull request description.
  Verify: inspection · review — the PR description holds a working link to the demo video
- AC-75 [ubiquitous] (US7) DevDigest shall hold in the feature pull request this spec, written by `spec-creator`, and its implementation plan, written by `implementation-planner`.
  Verify: inspection · review — the PR diff contains `specs/SPEC-02-pr-brief.md` and the plan file under `specs/plans/`
- AC-76 [ubiquitous] (US7) DevDigest shall have this spec and its plan committed before the first commit that changes feature code.
  Verify: inspection · review — `git log` of the PR branch shows the spec and plan commits older than the first commit touching `server/src`, `client/src` or `reviewer-core/src`
- AC-77 [ubiquitous] (US7) DevDigest shall have in the feature pull request description a cross-model review note that names the model of another family that reviewed the plan and what it found.
  Verify: inspection · review — the PR description holds the note with the model name and its findings
- AC-78 [ubiquitous] (US7) DevDigest shall have the final `plan-verifier` report attached to the feature pull request, with no requirement marked not met or partial.
  Verify: inspection · review — the attached report lists every `SPEC-02/AC-n` and `NFR-n` as met or not verifiable with a reason
- AC-79 [ubiquitous] (US7) DevDigest shall have the `workflow-retro` result and the cost report of the pipeline run attached to the feature pull request.
  Verify: inspection · review — both artefacts are attached to or linked from the PR

## Edge cases
- EC-1 PR with no changed files → AC-29
- EC-2 Binary or oversized PR file with no patch: a focus item on it is kept, and the click shows the not-in-diff message → AC-24, AC-66
- EC-3 Renamed file: validated and linked under its new path → AC-21, AC-23
- EC-4 Very large PR whose facts exceed the input budget → AC-13, AC-14
- EC-5 Intent never detected for the PR → AC-15, AC-52
- EC-6 Intent detected for an older head commit → AC-16
- EC-7 Repo not indexed and not cloned, so blast radius is unavailable → AC-17, AC-51
- EC-8 Blast radius computed on the degraded path, with data → AC-14, OQ-5
- EC-9 Repo has no clone, so documents are unavailable → AC-19
- EC-10 GitHub not configured, or a linked issue returns 404 or is rate-limited → AC-18
- EC-11 Model timeout, provider error, or output failing the contract after retries → AC-27, AC-43
- EC-12 No API key for the provider of the `risk_brief` model (registry default is `openai`) → AC-28
- EC-13 Model invents paths, repeats items, or returns more than the cap → AC-21, AC-23, AC-25, AC-26
- EC-14 Risk with one valid and one invented reference → AC-21, AC-22
- EC-15 Every risk and focus item is dropped by validation → AC-59, AC-61
- EC-16 New commit pushed after generation → AC-33, AC-47
- EC-17 Stored brief JSON from an older shape → AC-31
- EC-18 Double click on Generate, or two tabs generating at once → AC-41, AC-5
- EC-19 PR id from another workspace → AC-30
- EC-20 PR deleted with its brief → non-goal
- EC-21 PR closed or merged → AC-38
- EC-22 User leaves the page while a generation runs → AC-5, AC-45
- EC-23 Model changed in Settings after a brief was generated → AC-35, AC-70
- EC-24 Prompt injection in the PR description, linked issue, documents, intent text or blast symbol names → AC-20, AC-7
- EC-25 Model text holding HTML or Markdown → AC-72
- EC-26 Secrets inside the description, issue or documents are sent to the provider → non-goal
- EC-27 Deep link into a collapsed role group or an auto-collapsed large file → AC-63
- EC-28 Deep link to a line outside the shown diff → AC-67
- EC-29 PR without a completed review → AC-69
- EC-30 Repeated paid generations in a short time → AC-32
- EC-31 Brief cost or tokens unknown → AC-71
- EC-32 Hand-edited deep-link URL naming a file outside the PR → AC-66

## Non-functional requirements
- NFR-1 [cost] The server shall make exactly one `completeStructured` invocation per generation request and none per brief read request.
  Verify: test · integration — `MockLLMProvider.calls` grows by 1 per `POST` and by 0 per `GET`
- NFR-2 [cost] The server shall send at most 8,000 tokens of model input per generation, counted by the server tokenizer over the user message.
  Verify: test · integration — for an oversized fixture the tokenizer count of the recorded user message is at most 8,000
- NFR-3 [security] The server shall store no model output that has not passed the brief output contract and the file validation.
  Verify: test · integration — invalid fixtures leave the stored brief unchanged, and valid ones store only validated items
- NFR-4 [observability] The server shall write exactly one brief generation log line per generation request, holding no PR, issue or document text.
  Verify: test · integration — a captured logger holds one `risk_brief` line per request, and none of the fixture's description, issue or document text
- NFR-5 [performance] The server shall answer a brief read request within 300 ms at p95 for a stored brief with 8 risks and 8 focus items.
  Verify: analysis · measurement — time 20 `GET /pulls/:id/brief` requests on a developer machine; the 19th fastest is at most 300 ms
- NFR-6 [accessibility] The client shall make every brief action (generate, refresh, expand a risk, open a risk reference, open a focus item) operable with the keyboard alone, with a visible focus indicator.
  Verify: test · unit — each action is reached with Tab and triggered with Enter or Space
- NFR-7 [i18n] The client shall take every new user-visible string of the brief from the `brief` message namespace, and the verdict banner strings from `prReview`.
  Verify: inspection · review — the new components hold no hard-coded user-facing string, and `client/messages/en/brief.json` holds the new keys
- NFR-8 [reliability] The server shall leave the stored brief unchanged when a generation fails.
  Verify: test · integration — after a failing refresh, `GET` returns the brief stored before it, byte for byte
- NFR-9 [compatibility] The server shall read a stored brief that fails the current brief contract as no brief, without an error response.
  Verify: test · integration — an old-shape row returns 200 with `brief: null`

## Interfaces
- `GET /pulls/:id/brief` — new — returns the stored brief of the PR, or no brief, with the stale flag computed on
  read. No LLM call.
- `POST /pulls/:id/brief` — new — runs one generation and returns the stored brief. Per-route rate limit 10 per
  minute. Errors: 404 (PR outside the workspace), 422 (no changed files), 502 (model call or output contract failed),
  configuration error naming Settings (no API key).
- `PrBrief` contract (`contracts/brief.ts`) — changed, in both `vendor/shared` copies — gains `summary` and
  `review_focus[{ file, line, reason }]`. `intent` and `blast` become optional. `history` is no longer required. The
  stored brief record also carries the head SHA, the stale flag (on read), generation metadata (provider, model,
  attempts, tokens in and out, cost, generation time) and the input inventory.
- Brief model output contract `{ summary, risks[], review_focus[] }` — new — the schema passed to `completeStructured`.
- `Risk` contract — unchanged shape — `file_refs` entries use the risk-reference format `path`, `path:line` or
  `path:start-end`.
- `pr_brief` table (`pr_id`, `json`) — unchanged, no migration — holds one brief per PR. The head SHA is stored
  inside the JSON.
- `risk_brief` feature model setting — unchanged — resolved per workspace with the registry default as fallback.
- `GET /pulls/:id/intent` and the stored intent — unchanged — read by the brief, never classified by it.
- Repo-intel blast-radius read for a repo and a list of changed files (server-internal) — unchanged — gives changed
  symbols, callers with file and line, and a degraded flag. The brief builds the blast summary from it.
- `GET /pulls/:id/smart-diff` role classification — unchanged — gives each PR file's role.
- `GET /pulls/:id` (`PrDetail.files`, `head_sha`) — unchanged.
- `GET /pulls/:id/reviews` — unchanged — gives the newest completed review for the verdict banner.
- Project Context attachments (`GET /agents/:id/context`, `GET /skills/:id/context`) — unchanged — read for the
  document union.
- Client URL of the PR page — changed — `?tab=diff` also accepts `file=<path>` and `line=<n>`.
- i18n namespace `brief` — changed — new keys for the section, generate, refresh, stale, missing inputs, inputs
  used, Risk areas, Review focus, not-in-diff and line-not-in-diff; `block.risks` reads "Risk areas";
  `unavailableHint` is reworded for user-triggered generation. `prReview` — unchanged.
- MCP server tools — unchanged.

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| PR title | stored PR | PR author | untrusted | sent to the model |
| PR description | stored PR | PR author | untrusted | sent to the model; dropped by the budget rule of AC-13 |
| Linked issue text | GitHub via server | issue authors | untrusted | same gathering rules as intent |
| Project-context document text | repo clone | repo committers | untrusted | union of enabled agents' attachments |
| Project-context document paths | stored attachments, repo clone | users, repo committers | untrusted | used as block labels |
| Intent record | stored intent | earlier LLM call over PR content | untrusted | LLM output derived from untrusted sources |
| Blast radius data | repo-intel index of the clone | repo committers' code | untrusted | symbol names and file paths |
| Diff stats and hunk ranges | stored PR files | PR author | untrusted | paths and header numbers only, no code lines |
| LLM brief output | `risk_brief` model | model | untrusted | summary, risks, focus items |
| PR id param | URL | user or local API caller | untrusted | checked against the workspace |
| Deep-link query params | client URL | user or anyone sharing a link | untrusted | `file`, `line` |
| `risk_brief` model choice | workspace settings | user | trusted | validated by the settings contract |
| Newest completed review | stored review | DevDigest after validation | trusted | verdict, score, counts |
| Feature request (Ukrainian) | `specs/designs/pr-brief/README.md` | user | trusted (as a source) | P1/P2/P3 criteria |
| Design: Overview with full brief | `specs/designs/pr-brief/01-overview-brief-full.png` | user | trusted (as a source) | |
| Design: Files changed after focus click | `specs/designs/pr-brief/02-files-changed-after-focus-click.png` | user | trusted (as a source) | |
| Design: Generate area | `specs/designs/pr-brief/03-ac-generate-button.png` | user | trusted (as a source) | shows the populated brief, not the empty state |
| Design: brief generated | `specs/designs/pr-brief/04-ac-brief-generated.png` | user | trusted (as a source) | |
| Design: focus click target | `specs/designs/pr-brief/05-ac-focus-click-files-changed.png` | user | trusted (as a source) | |

## Untrusted inputs
- PR title — indirect prompt injection (LLM01) — see AC-20, AC-7; rendered by the client as text.
- PR description — indirect prompt injection (LLM01) and unbounded consumption (LLM10) — see AC-20, AC-13. Its text
  goes to the `risk_brief` provider; redaction is a non-goal.
- Linked issue text — indirect prompt injection and unbounded consumption — see AC-20, AC-12, AC-13.
- Project-context document text — indirect prompt injection and unbounded consumption — see AC-20, AC-13. Sent to the
  provider (sensitive information disclosure, LLM02); redaction is a non-goal.
- Project-context document paths — label injection — escaped as block labels, as SPEC-01/AC-53 requires for the
  review engine; see AC-20.
- Intent record — second-order prompt injection (LLM output built from untrusted content) — see AC-20, AC-16.
- Blast radius data — prompt injection through symbol names and paths — see AC-20; paths also bound the validation
  set (AC-21, AC-23).
- Diff stats and hunk ranges — leaking code bodies to the provider — see AC-9; prompt injection through file paths —
  see AC-20.
- LLM brief output — improper output handling (LLM05) and misinformation (LLM09) — validated by contract (AC-7),
  grounded to brief files and hunk ranges (AC-21 to AC-24), capped (AC-26), rendered as plain text (AC-72), never
  stored unvalidated (NFR-3).
- PR id param — spoofed identifiers — see AC-30.
- Deep-link query params — a path or line that is not in the diff, or markup in the path — see AC-66, AC-67; the
  client renders the path as text and only matches it against the PR's files.

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-48, AC-49, AC-50, AC-70, AC-71, AC-72 | EC-1, EC-11, EC-12, EC-17, EC-18, EC-19, EC-21, EC-22, EC-23, EC-25, EC-30, EC-31 | test, inspection |
| US2 | AC-21, AC-22, AC-26, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-66 | EC-3, EC-13, EC-14, EC-15 | test |
| US3 | AC-23, AC-24, AC-25, AC-26, AC-60, AC-61, AC-62, AC-63, AC-64, AC-65, AC-66, AC-67 | EC-2, EC-3, EC-13, EC-15, EC-27, EC-28, EC-32 | test |
| US4 | AC-2, AC-5, AC-33, AC-45, AC-46, AC-47 | EC-16, EC-18, EC-22 | test |
| US5 | AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-51, AC-52, AC-53 | EC-4, EC-5, EC-6, EC-7, EC-8, EC-9, EC-10, EC-24 | test |
| US6 | AC-68, AC-69 | EC-29 | test |
| US7 | AC-73, AC-74, AC-75, AC-76, AC-77, AC-78, AC-79 | — | inspection |
| NFR-1 | AC-2, AC-4, NFR-1 | — | test |
| NFR-2 | AC-9, AC-13, NFR-2 | EC-4 | test |
| NFR-3 | AC-7, AC-20, AC-72, NFR-3 | EC-24, EC-25 | test |
| NFR-4 | AC-34, NFR-4 | — | test |
| NFR-5 | NFR-5 | — | analysis |
| NFR-6 | AC-56, NFR-6 | — | test |
| NFR-7 | NFR-7 | — | inspection |
| NFR-8 | AC-27, NFR-8 | EC-11 | test |
| NFR-9 | AC-31, NFR-9 | EC-17 | test |

Feature-request criteria (`specs/designs/pr-brief/README.md`, "Критерії приймання"):

| Criterion | Covered by |
|-----------|------------|
| P1-1 PR Brief block on Overview; Generate brief button while there is no brief (`03-ac-generate-button.png`) | AC-37, AC-38 |
| P1-2 After generation: summary, Risk areas, Review focus; Intent and Blast radius side by side, or missing inputs named (`04-ac-brief-generated.png`) | AC-48, AC-49, AC-50, AC-54, AC-60, AC-15, AC-17, AC-51, AC-52 |
| P1-3 Each risk has a title and a file; each focus item has file:line and a reason | AC-56, AC-22, AC-60, AC-7 |
| P1-4 Every file in Risk areas and Review focus is in the PR or the blast-radius map | AC-21, AC-22, AC-23, AC-24 |
| P1-5 Clicking a focus item opens Files changed at that file (`05-ac-focus-click-files-changed.png`) | AC-62, AC-63 |
| P1-6 After reload the brief appears at once without generation; refresh regenerates | AC-2, AC-45, AC-46 |
| P1-7 The PR holds spec.md and plan.md made by spec-creator and implementation-planner | AC-75 |
| P1-8 Open PR with an implementation description and a demo video | AC-73, AC-74 |
| P2-1 Spec and plan committed before feature code | AC-76 |
| P2-2 Cross-model review note in the PR description | AC-77 |
| P2-3 Final plan-verifier report attached, no open requirements | AC-78 |
| P2-4 Exactly one model call, visible in trace or logs | AC-4, AC-34, NFR-1, NFR-4 |
| P2-5 Input within the spec budget; no diff hunk bodies | AC-9, AC-13, NFR-2 |
| P2-6 Output validated by the contract; summary and review_focus in both `brief.ts` copies | AC-7, AC-36 |
| P2-7 Model taken from the `risk_brief` setting, not hard-coded | AC-3 |
| P2-8 Cache bound to the SHA; after a new commit the brief is marked stale | AC-5, AC-33, AC-47 |
| P2-9 Clicking a focus item scrolls the diff to the exact line | AC-64, AC-65 |
| P3-1 Banner with verdict and PR score of the latest review (VerdictBanner) | AC-68, AC-69 |
| P3-2 A risk expands to show its explanation | AC-57 |
| P3-3 Clicking a risk also opens the file in Files changed | AC-58 |
| P3-4 "File not in this PR's diff" message | AC-66 |
| P3-5 Skeleton while the brief is generating | AC-40 |
| P3-6 Labels come from `client/messages/en/brief.json` | NFR-7 |
| P3-7 workflow-retro result and cost report attached to the PR | AC-79 |

## Decisions
- D1 Q1 Blast radius source → (a) the brief server reads the repo-intel blast-radius result directly; code builds
  the summary and blast files; the client shows a compact Blast radius block from the brief data. The full L04 route
  and card are a non-goal — user, 2026-12-05
- D2 Q2 Project-context documents → (a) union of the attachments of all enabled agents in the workspace and their
  effective skills, deduped by path, in agent order (AC-11) — user, 2026-12-05
- D3 Q3 Focus lines → (a) the model receives hunk ranges (header numbers only); a focus item on a PR file with hunks
  is kept only if its line is inside a range; blast-file lines are kept as given (AC-10, AC-24) — user, 2026-12-05
- D4 Q4 New commit → (a) the brief stays visible with a stale badge and a refresh; no automatic paid call (AC-33,
  AC-47) — user, 2026-12-05
- D5 Q5 Budget → (a) 8,000 tokens by the server tokenizer, with the drop order of AC-13; every cut is recorded in the
  input inventory — user, 2026-12-05
- D6 Q6 "Exactly one call" → (a) one `completeStructured` invocation per generation; its built-in schema re-asks are
  allowed and recorded as `attempts` in the log line and the brief (AC-4, AC-34, AC-35) — user, 2026-12-05
- D7 Q7 Verdict banner → (a) the newest completed review of the PR, any agent; the banner text is the brief summary;
  without a review only the summary shows (AC-68, AC-69) — user, 2026-12-05
- D8 UX1 Brief footer with model, tokens, cost, time, short SHA → accepted (AC-70, AC-71) — user, 2026-12-05
- D9 UX2 Collapsible "Inputs used" list → accepted (AC-53) — user, 2026-12-05
- D10 UX3 Deep link in the URL with file and line highlight → accepted (AC-62, AC-65) — user, 2026-12-05
- D11 UX4 Brief Risk areas in the Intent column; intent's own chips hidden while a brief exists → accepted (AC-54,
  AC-55) — user, 2026-12-05
- D12 UX5 Model name shown next to Generate brief → accepted (AC-39) — user, 2026-12-05
- D13 Draft core → accepted as proposed: goals, non-goals, defaults (issue gathering as intent; caps 8 risks and 8
  focus items enforced in code; risk-reference format; empty PR refused without a call; failed generation keeps the
  previous brief; rate limit 10 per minute; `brief` namespace keys), US1–US7, NFR-1 to NFR-9 — user, 2026-12-05
- D14 Process and delivery DoD items kept as inspection-verified AC-73 to AC-79 under US7 — user, 2026-12-05
- D15 Research → none was run; every fact came from the repo during discovery
- D16 Design gaps → G1 resolved by D1; G2 by D2; G3 by D3; G4 by D11; G5 by D8; G6 by AC-38, AC-40, AC-43, AC-44,
  AC-28, AC-47, AC-69; G7 by AC-63 to AC-67; G8 by the `brief` namespace changes in Interfaces and NFR-7; G9 by the
  risk-reference format in Interfaces and AC-21, AC-58; G10 by making `history` no longer required (Interfaces)
- D17 Discovery corner cases E1–E22 → EC-1 to EC-32; secret redaction (E20) is a non-goal (EC-26)
- D18 The Intent block on the brief is the existing intent card with live intent data, not a snapshot copied into
  the brief (OQ-6)

## Open questions
- OQ-1 In which order are agents taken for the project-context document union? — status: assumed: agent creation order, oldest first
- OQ-2 What end-to-end generation time is acceptable? — status: assumed: no target beyond the existing provider timeout of 90 s per attempt; measure in the demo
- OQ-3 Are 8 risks and 8 focus items the right caps? — status: assumed: yes, enforced in code after validation, not as schema limits
- OQ-4 Is the 10-per-minute generation limit per client or per workspace? — status: assumed: per client, as the intent detection route
- OQ-5 How is a degraded blast-radius result with data treated? — status: assumed: used, recorded in the input inventory with status `degraded` and its reason; a result with no changed symbols counts as missing
- OQ-6 Should the Intent block show the intent snapshot the brief was built from? — status: assumed: no, it shows the live stored intent through the existing intent card; the input inventory records whether intent was stale at generation
