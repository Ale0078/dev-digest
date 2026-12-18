# Spec: Export to CI — run a finished review agent in GitHub Actions
Spec ID: SPEC-04
Status: draft
Supersedes: none
Modules: server, client (ships the existing agent-runner bundle unchanged)
Milestone: M6
Related: README.md#roadmap (M6 "Export to CI"), specs/designs/export-to-ci/, agent-runner/README.md
Approved: —

## Problem and user
An agent author tunes a reviewer agent in the local DevDigest studio (prompt, model, skills, gate) and wants it to
review every pull request of a real repository automatically, also while the studio is offline. Today that means
hand-writing CI config, copying the prompt and skills by hand, and never seeing the CI results in DevDigest. With this
feature the author opens the agent's CI tab, walks through a four-step Export to CI wizard, and DevDigest opens a pull
request on the agent's own branch `devdigest/ci-<agent-slug>` that adds a self-contained GitHub Actions workflow for
that agent, the agent manifest, its skills, an empty memory file and the shared bundled runner. Several agents can run
in one repository, each installed and updated independently. The CI config goes through review like any code. CI results come back
into the studio when the author clicks Refresh (the studio pulls from GitHub; GitHub never calls the local studio) and
show on a CI Runs page and on the agent's CI tab, next to the repositories the agent is installed in and the
"Fail CI on" gate. Repository maintainers get the review posted on their PRs and a check that fails when the gate
triggers. This is a deliberately minimal first iteration; later iterations extend it.

## Goals / Non-goals
### Goals
- G1 An agent author exports an agent to GitHub Actions through a guided wizard and gets a reviewable PR, never a
  direct change to the default branch; a zip download is the fallback.
- G2 The exported workflow is self-contained: it runs the bundled runner directly and uses no DevDigest marketplace
  action.
- G3 CI results reach the local-first studio without any inbound network path and are stored as agent runs with
  source `ci`.
- G4 The author sees where the agent is installed and the latest CI result per repository, and controls when CI fails.
- G5 The author monitors CI runs (PR, repository, agent, verdict, findings, cost, duration, Actions link) in one place.

### Non-goals
- Generating config for CircleCI, Jenkins or the Generic CLI (shown disabled, "Coming soon").
- The multi-run service and the PR feed: CI runs are never linked to imported PRs and never change PR-list counts,
  cost or per-PR run history.
- Content for the memory file (it ships empty; memory arrives in a later milestone).
- The agent Stats tab and the global navigation items Memory, Multi-Agent Review and Agent Performance shown in the
  mockups.
- A GitHub App, webhooks or a tunnel for push-based ingest.
- Reviewing pull requests from forks in CI.
- Known risk, accepted: a same-repository PR author can alter the exported files inside their own PR (lower the gate,
  forge the result file). The studio only schema-validates what it ingests.
- Known risk, accepted: an edited workflow that drops the runner step or the artifact upload is committed as typed;
  its runs never reach DevDigest. Only a YAML parse check applies.
- Known risk, accepted: exporting to a public repository makes the agent's system prompt and skills public; the
  wizard shows no notice.
- Removing the deprecated CI-run table and contract (a later migration).
- Changes to the runner or to how the review engine handles empty or oversized diffs.
- MCP tools for CI.
- Detecting, migrating or cleaning up an earlier single-agent layout (`devdigest-review.yml`, `.devdigest/agents/`,
  branch `devdigest/ci`): the feature is unreleased.
- Known risk, accepted: two agents' export PRs both add the shared runner file; identical content merges cleanly,
  while differing runner versions can conflict and the user resolves the conflict in GitHub.

### Deferred to later iterations
Cut from this iteration on purpose; the implementation plan does not reintroduce them:
- installation state detection (`PR open`, `Active`, `Removed`) and the `Config outdated` marker;
- automatic refresh and conditional-request (ETag) optimisation;
- the public-repository notice on Preview;
- the estimated cost per CI run on Configure;
- mapping OpenAI or Anthropic models to OpenRouter model ids;
- protection against in-PR tampering of the exported files;
- warnings when the edited workflow drops the runner or upload step;
- filters on the CI Runs page (period, agent, repository, status);
- live check of whether a repository secret is set.

## Glossary
- **Agent** — a DevDigest reviewer agent (prompt, model, skills, gate), not a Claude Code subagent.
- **Bundle** — the files the wizard generates for one agent: manifest, skills, memory file, runner, workflow.
- **Runner** — the existing bundled `agent-runner` script shipped inside the bundle and executed by the workflow; one
  copy per repository, shared by every agent installed there.
- **Agent slug** — the file-safe name of an agent in one repository, fixed at the agent's first export to that
  repository and stored on its installation; it names the agent's folder, workflow file and export branch, and does
  not change when the agent is renamed.
- **Agent folder** — `.devdigest/<agent-slug>/`, holding that agent's manifest, skills and memory file.
- **Installation** — the record that one agent was exported to one repository, with the agent slug, export date,
  export PR link, exported gate value and the chosen triggers and "Post results as" mode. A repository holds several
  installations, at most one per agent.
- **Export PR** — the pull request DevDigest opens in the target repository from the agent's branch
  `devdigest/ci-<agent-slug>`.
- **CI run** — one execution of an agent's own workflow on a PR, stored as an agent run with source `ci`.
- **Gate / "Fail CI on"** — the existing per-agent setting (four values) that decides from finding severity whether a
  CI review requests changes and fails the job.
- **Refresh** — the studio pulling workflow runs and their result artifacts from GitHub on the user's click.

## User stories
- US1 As an agent author, I want to choose GitHub Actions and a workspace repository as the target, so that the agent runs where my PRs are.
- US2 As an agent author, I want to preview every file that will be shipped and edit the workflow, so that I know exactly what lands in the repository.
- US3 As an agent author, I want to choose the triggers and how results are posted, so that CI behaves as my team expects.
- US4 As an agent author, I want DevDigest to open a PR with the files or give me a zip, so that the CI config is reviewed like any code.
- US5 As an agent author, I want to see the repositories where the agent is installed with their latest CI result, so that I know where it runs and whether it works.
- US6 As an agent author, I want to set when CI fails, so that findings of a chosen severity block merges through a required check.
- US7 As an agent author, I want to see all CI runs with PR, repository, agent, verdict, findings, cost, duration and Actions link, so that I can monitor the agent in production.
- US8 As an agent author, I want CI results to reach my local studio without exposing it to the internet, so that CI runs are recorded next to my local runs.
- US9 As a repository maintainer, I want the agent's review posted on my PR and the check failing per the gate, so that I can block merges on serious findings.

## Acceptance criteria (EARS)
- AC-1 [event] (US1) WHEN the user clicks "Add to CI" on an agent's CI tab, the client shall open the Export to CI wizard at the Target step with the steps Target, Configure, Preview and Install in this order.
  Verify: test · unit — the dialog renders four steps in that order with Target active.
- AC-2 [ubiquitous] (US1) The client shall show GitHub Actions as the only selectable target, marked "recommended", and CircleCI, Jenkins and Generic CLI as disabled options labelled "Coming soon".
  Verify: test · unit — only the GitHub Actions card is selectable; the three others are disabled with the "Coming soon" label.
- AC-3 [ubiquitous] (US1) The client shall offer as target repositories exactly the repositories connected in the current workspace.
  Verify: test · unit — the repository picker lists the workspace repositories returned by the API and offers no free-text entry.
- AC-4 [unwanted] (US1) IF an export or preview request names a repository that is not connected in the caller's workspace, THEN the server shall answer with a not-found error and make no GitHub call.
  Verify: test · integration — the response is 404 and the fake GitHub client records zero calls.
- AC-5 [unwanted] (US1) IF the agent's provider is not OpenRouter, THEN the client shall disable Continue on the Target step and show "CI supports OpenRouter agents only".
  Verify: test · unit — for an agent with provider openai, Continue is disabled and the message is shown.
- AC-6 [withdrawn] — more than one agent per repository is supported (D26); an export or preview for a repository where other agents are installed is accepted (see AC-84, AC-85).
- AC-7 [ubiquitous] (US1) The client shall show on the Target step "Update" for each repository where this agent is already installed and "Install" for every other repository.
  Verify: test · unit — with this agent installed in repository A only, A's option reads "Update", repository B's reads "Install", and Continue is enabled for both.
- AC-8 [ubiquitous] (US3) The client shall preselect the triggers `pull_request: opened` and `pull_request: synchronize` and leave `pull_request: reopened` unselected.
  Verify: test · unit — on first open of Configure, two trigger chips are checked and the reopened chip is unchecked.
- AC-9 [unwanted] (US3) IF the user deselects every trigger, THEN the client shall disable Continue and show "Select at least one trigger".
  Verify: test · unit — after unchecking all chips, Continue is disabled and the message is shown.
- AC-10 [ubiquitous] (US3) The client shall offer "Post results as" with the options GitHub review (preselected, marked "recommended"), PR comment, and None (exit code only).
  Verify: test · unit — three radio options render; GitHub review is checked and carries the recommended badge.
- AC-11 [ubiquitous] (US3) The client shall list the expected secrets OPENROUTER_API_KEY and GITHUB_TOKEN as a static checklist, with GITHUB_TOKEN described as provided by GitHub Actions.
  Verify: test · unit — both secret names are listed and no "not set" or "ready" status is shown.
- AC-12 [ubiquitous] (US3) The client shall show the merge-blocking hint that a "Fail CI on" gate plus a required status check in branch protection blocks merges, with no GitHub App needed.
  Verify: test · unit — the hint is rendered on Configure and contains no claim that a GitHub App is required.
- AC-13 [ubiquitous] (US3) The server shall write into the generated workflow the triggers and the "Post results as" mode chosen in Configure.
  Verify: test · unit — a preview with triggers opened and reopened and mode PR comment yields a workflow with exactly those trigger types and the runner's post mode set to PR comment.
- AC-14 [state] (US2) WHILE the bundle preview is being generated, the client shall show a loading state in the file list with Continue disabled.
  Verify: test · unit — with a pending preview request, the loading indicator is visible and Continue is disabled.
- AC-15 [event] (US2) WHEN the user continues from Configure, the client shall show on Preview the path of every bundle file, with the workflow file selected.
  Verify: test · unit — the list shows the paths returned by the preview API and the workflow content is visible.
- AC-16 [ubiquitous] (US2) The server shall generate a bundle of exactly the agent manifest, one file per enabled linked skill, an empty memory file, the runner, and the workflow file, at the paths named in Interfaces.
  Verify: test · integration — the preview for an agent with two enabled skills lists exactly six files at those paths, and the memory file has zero bytes.
- AC-17 [ubiquitous] (US2) The client shall show the workflow file as editable and every other bundle file as read-only.
  Verify: test · unit — only the workflow file shows the "editable" badge and an editable text area.
- AC-18 [unwanted] (US2) IF the edited workflow is not valid YAML, THEN the client shall disable Continue and show the parse error with its line number.
  Verify: test · unit — after typing an unclosed bracket, Continue is disabled and the error names the line.
- AC-19 [event] (US2) WHEN the user reaches Preview after changing a Configure setting while the workflow holds manual edits, the client shall ask whether to discard the edits and regenerate the workflow.
  Verify: test · unit — edit the workflow, go back, change a trigger, continue: a confirmation dialog appears; on cancel the edited text is kept.
- AC-20 [unwanted] (US2) IF the runner bundle is unavailable on the server, THEN the client shall show "The CI runner is not built" on Preview with Continue disabled.
  Verify: test · unit — with the API returning the runner-unavailable error code, the message is shown and Continue is disabled.
- AC-21 [unwanted] (US2) IF generating the bundle preview fails for another reason, THEN the client shall show the error on Preview with a Retry button.
  Verify: test · unit — with a 500 from the preview API, the error and Retry are shown; Retry re-sends the request.
- AC-22 [unwanted] (US2) IF a submitted workflow text exceeds 64 KB, THEN the server shall reject the request with a validation error and make no GitHub call.
  Verify: test · integration — a 65 KB workflow yields 422 and the fake GitHub client records zero calls.
- AC-23 [ubiquitous] (US9) The server shall generate a workflow that runs the bundled runner directly with Node.js and references no action outside GitHub's own `actions` organization.
  Verify: test · unit — the parsed workflow has a step running the runner path with `node`, and every `uses:` value starts with `actions/`.
- AC-24 [ubiquitous] (US9) The server shall generate a workflow that passes the LLM key from the repository secret OPENROUTER_API_KEY and the GitHub token from the Actions-provided GITHUB_TOKEN.
  Verify: test · unit — the workflow's env references `secrets.OPENROUTER_API_KEY` and `secrets.GITHUB_TOKEN` and no other secret.
- AC-25 [ubiquitous] (US9) The server shall generate a workflow whose token permissions are exactly read on contents, write on pull requests and write on issues.
  Verify: test · unit — the parsed `permissions` block equals `{contents: read, pull-requests: write, issues: write}`.
- AC-26 [ubiquitous] (US9) The server shall generate a workflow whose review job is skipped for pull requests whose head repository is a fork.
  Verify: test · unit — the review job carries a condition comparing the head repository with the base repository.
- AC-27 [ubiquitous] (US9) The server shall generate a workflow whose review job is skipped for draft pull requests.
  Verify: test · unit — the review job condition excludes draft pull requests.
- AC-28 [ubiquitous] (US9) The server shall generate a workflow that cancels an in-progress review of a PR by the same agent when a newer run of that agent for the same PR starts.
  Verify: test · unit — the workflow declares a concurrency group keyed by the agent slug and the PR number with cancel-in-progress enabled; the workflows of two agents have different groups.
- AC-29 [ubiquitous] (US9) The server shall generate a workflow that pins the runner operating-system image and Node.js major version 22.
  Verify: test · unit — `runs-on` is a versioned image label, not `ubuntu-latest`, and the Node.js major is 22.
- AC-30 [ubiquitous] (US8) The server shall generate a workflow that uploads the run result file as a workflow artifact also when the review step exits non-zero.
  Verify: test · unit — the upload step uses `actions/upload-artifact` with a condition that runs after a failed review step.
- AC-31 [ubiquitous] (US9) DevDigest shall decide the CI verdict and the job exit code from the grounded findings and the exported gate value, never from the model's self-reported verdict.
  Verify: test · unit — a stubbed model reporting "approve" with one grounded critical finding and gate critical yields REQUEST_CHANGES and exit code 1.
- AC-32 [ubiquitous] (US9) DevDigest shall post the CI result to the PR in the "Post results as" mode set by the workflow.
  Verify: test · unit — with the post mode set to GitHub review, PR comment and None, the fake fetch receives one review, one issue comment and no POST respectively.
- AC-33 [unwanted] (US9) IF a CI run fails before a grounded review exists, THEN DevDigest shall end the job with a non-zero exit code without posting to the PR.
  Verify: test · unit — with a missing OPENROUTER_API_KEY, the runner returns exit code 1 and the fake fetch receives no POST.
- AC-34 [ubiquitous] (US4) The client shall offer on Install the options "Open a PR with these files" (preselected, marked "recommended") and "Download files as a zip", stating the number of files from the generated list.
  Verify: test · unit — both cards render, the PR option is selected, and a six-file preview reads "6 generated files".
- AC-35 [event] (US4) WHEN the user installs with "Open a PR", the server shall commit every bundle file in one commit on the agent's branch `devdigest/ci-<agent-slug>` created from the repository's default branch.
  Verify: test · integration — the fake GitHub client receives one commit with all bundle paths on `devdigest/ci-<agent-slug>`, based on the repository's default branch also when it is not `main`.
- AC-36 [event] (US4) WHEN the commit succeeds and no open PR has the agent's branch as head, the server shall open a PR titled "Add DevDigest CI review" from that branch into the default branch.
  Verify: test · integration — one PR is opened with that title, the agent's branch as head and the default branch as base, and its URL is in the response.
- AC-37 [state+event] (US4) WHILE an open PR with the agent's branch as head exists, WHEN the user installs that agent, the server shall add the new commit to that branch and return the existing PR's URL without opening a second PR.
  Verify: test · integration — with an existing open PR for agent A, zero PRs are opened and the response carries the existing URL; an open export PR of agent B in the same repository is left unchanged.
- AC-38 [unwanted] (US4) IF the agent's branch exists without an open PR, THEN the server shall base the new commit on the current tip of the default branch.
  Verify: test · integration — with a stale branch and a closed PR, the new commit's parent is the default-branch tip.
- AC-39 [ubiquitous] (US4) The server shall not write to the repository's default branch during an export.
  Verify: test · integration — across all export tests the fake GitHub client records no ref update on the default branch.
- AC-40 [ubiquitous] (US4) The server shall use in every re-export of an agent to a repository the agent slug stored at that agent's first export to it, for the agent folder, the workflow file and the export branch.
  Verify: test · integration — after renaming the agent and re-exporting, the commit writes the manifest, skills, memory file and workflow at the paths of the first export, on the first export's branch.
- AC-41 [event] (US4) WHEN the install with "Open a PR" succeeds, the server shall record or update the agent's installation in that repository with the export date, PR URL, exported gate value, triggers and "Post results as" mode.
  Verify: test · integration — two successive exports of one agent to one repository leave one installation holding the second export's values.
- AC-42 [event] (US4) WHEN the user downloads the bundle as a zip, the server shall record or update the agent's installation in that repository with the export date and no PR URL.
  Verify: test · integration — after a zip download the installation list returns the repository with an empty PR link.
- AC-43 [event] (US4) WHEN the install succeeds, the client shall show the PR link with a static checklist: add OPENROUTER_API_KEY to the repository's Actions secrets, merge the PR, optionally require the check in branch protection.
  Verify: test · unit — after a successful install the PR link and the three checklist items render.
- AC-44 [unwanted] (US4) IF the GitHub token lacks permission to write workflow files, THEN the client shall show "Your GitHub token can't write workflow files — add the workflow scope (classic token) or Workflows: write (fine-grained token)" with a Retry button and the zip option available.
  Verify: test · unit — with the API returning the workflow-permission error code, the message, Retry and the zip option are shown.
- AC-45 [unwanted] (US4) IF no GitHub token is configured, THEN the client shall show on Install "Connect a GitHub token in Settings" with a link to Settings.
  Verify: test · unit — with the API returning the missing-token error code, the message and link are shown.
- AC-46 [unwanted] (US4) IF GitHub returns another error during install, THEN the client shall show the GitHub status code and message with a Retry button.
  Verify: test · unit — with a mocked 403 "Resource not accessible", the status, message and Retry are shown.
- AC-47 [state] (US4) WHILE an install request is in flight, the client shall disable the Install button and show "Installing…".
  Verify: test · unit — with a pending install request, the button is disabled and labelled "Installing…".
- AC-48 [unwanted] (NFR-6) IF an export to the same repository is already in progress, THEN the server shall reject the second request with a conflict error.
  Verify: test · integration — two concurrent export requests yield one success and one 409, and the fake GitHub client records one commit.
- AC-49 [event] (US4) WHEN the user installs with "Download files as a zip", the client shall download one zip archive holding exactly the bundle files at their repository paths.
  Verify: test · integration — the zip endpoint returns an archive whose entries equal the preview's file paths and contents.
- AC-50 [event] (NFR-7) WHEN the wizard closes, the client shall return focus to the button that opened it.
  Verify: test · unit — after closing with Escape, the "Add to CI" button has focus.
- AC-51 [ubiquitous] (US5) The client shall show a "CI" tab in the agent editor with one row per installation showing repository, target, "Installed <date>", the export PR link, and the latest ingested CI run's status, verdict and time.
  Verify: test · unit — with two mocked installations, two rows render with every listed value; a row without runs shows "No runs yet".
- AC-52 [ubiquitous] (US5) The client shall show next to the "CI deployment" heading the text "Active in N repos", where N is the number of the agent's installations.
  Verify: test · unit — with two installations the heading reads "Active in 2 repos".
- AC-53 [event] (US5) WHEN the user clicks "Update CI config" on an installation, the client shall open the wizard prefilled with that installation's repository, triggers and "Post results as" mode.
  Verify: test · unit — the wizard opens with the installation's values preselected.
- AC-54 [event] (US5) WHEN the user clicks "Add repository", the client shall open the wizard at the Target step with no repository selected.
  Verify: test · unit — the wizard opens at Target and the repository picker is empty.
- AC-55 [state] (US5) WHILE the agent has no installation, the client shall show on the CI tab an empty state with a button that opens the wizard.
  Verify: test · unit — with zero installations, the empty text and the button render; clicking opens the wizard.
- AC-56 [ubiquitous] (US5) The client shall state on the CI tab that pull requests from forks are not reviewed in CI.
  Verify: test · unit — the fork note is rendered on the CI tab.
- AC-57 [unwanted] (US5) IF refreshing one installation fails, THEN the client shall show that installation's error while showing the refreshed data of the other installations.
  Verify: test · integration — with one repository returning 404, that row carries the error and the other row shows its new run.
- AC-58 [ubiquitous] (US6) The client shall show the "Fail CI on" selector with the four values of the existing gate setting on the CI tab.
  Verify: test · unit — the selector renders on the CI tab with four options and the agent's current value selected.
- AC-59 [ubiquitous] (US6) The client shall show the Config tab without the CI gate selector.
  Verify: test · unit — the Config tab renders no "CI gate" field.
- AC-60 [event] (US6) WHEN the user changes "Fail CI on", the server shall save the new value on the agent without writing to GitHub.
  Verify: test · integration — the agent returns the new value and the fake GitHub client records zero calls.
- AC-61 [event] (US6) WHEN a changed "Fail CI on" value is saved for an agent with at least one installation, the client shall show "Applies in CI after you update the CI config and merge its PR" next to the selector.
  Verify: test · unit — after saving with one installation the notice is visible.
- AC-62 [event] (US8) WHEN the user clicks Refresh on the CI Runs page or the CI tab, the server shall fetch from GitHub, for every installation in the workspace, the runs of that installation's own workflow file created since that installation's last sync.
  Verify: test · integration — with agents A and B installed in one repository and two new runs of A's workflow plus one of B's on the fake GitHub client, the refresh lists each workflow file separately and stores two CI runs for A and one for B.
- AC-63 [event] (US8) WHEN a completed workflow run has a valid result artifact, the server shall store one CI run linked to the installation's agent, holding repository, PR number, findings count, cost, duration, GitHub run id and attempt, and Actions run URL.
  Verify: test · integration — the stored run, read through the CI runs API, has source `ci` and every listed value from the fixture artifact.
- AC-64 [ubiquitous] (US8) The server shall derive each ingested CI run's verdict from the artifact's severity counts and the installation's exported gate value.
  Verify: test · unit — counts {critical 1} with gate critical yield "changes requested"; the same counts with gate never yield "commented".
- AC-65 [unwanted] (US8) IF a completed workflow run has no result artifact or its artifact has expired, THEN the server shall store the CI run as failed with the reason "result unavailable" and unknown findings count and cost.
  Verify: test · integration — a run with no artifact and a run whose download returns 410 are both stored as failed with that reason.
- AC-66 [unwanted] (US8) IF a result artifact fails the result contract or the limits of NFR-3, THEN the server shall store the CI run as failed with the reason "invalid result" and keep none of the artifact's values.
  Verify: test · integration — an artifact with findings_count -1 yields a failed run whose findings count and cost are empty.
- AC-67 [state] (US8) WHILE a workflow run is in progress on GitHub, the server shall store it as a CI run with status running.
  Verify: test · integration — an in-progress run is stored as running and becomes done on a later refresh after completion.
- AC-68 [unwanted] (NFR-5) IF a refresh sees a GitHub run id and attempt already stored as completed, THEN the server shall leave that stored CI run unchanged.
  Verify: test · integration — two consecutive refreshes over the same completed runs leave the CI run count and values unchanged.
- AC-69 [ubiquitous] (US8) The server shall store each re-run attempt of a workflow run as its own CI run.
  Verify: test · integration — run id 7 attempts 1 and 2 yield two CI runs.
- AC-70 [ubiquitous] (US8) The server shall store CI runs without a link to imported pull requests.
  Verify: test · integration — after ingesting a CI run for PR #5 of an imported repository, PR #5's run history and its PR-list cost are unchanged.
- AC-71 [ubiquitous] (US8) The server shall attribute to each CI run the skills of the manifest its installation exported, so that skill usage stats count that run as using those skills.
  Verify: test · integration — after ingesting one CI run of an agent exported with skill S, skill S's stats count one more run that used it.
- AC-72 [unwanted] (US8) IF GitHub answers a refresh with a rate-limit error or a 5xx status, THEN the client shall show the error with the last synced time and keep showing the stored CI runs.
  Verify: test · unit — with the refresh API failing, the error and "Last synced" render above the previously loaded rows.
- AC-73 [ubiquitous] (US8) The client shall show a Refresh button and "Last synced <time>" on the CI Runs page and the CI tab.
  Verify: test · unit — with a mocked sync time, the button and the relative time render on both views.
- AC-74 [unwanted] (US8) IF the GitHub token cannot read Actions runs of an installed repository, THEN the client shall show "Your GitHub token can't read Actions runs — add Actions: read" for that repository.
  Verify: test · unit — with the API returning the actions-permission error code for one repository, the message is shown on its row.
- AC-75 [ubiquitous] (US7) The client shall show a "CI Runs" item in the sidebar navigation that opens the CI Runs page.
  Verify: test · unit — the sidebar renders "CI Runs" linking to the CI Runs route, active on that route.
- AC-76 [ubiquitous] (US7) The client shall show on the CI Runs page one row per CI run with time, PR number linked to the PR on GitHub, repository, agent, verdict, findings count, cost, duration, status and a link to the Actions run, newest first, 50 per page.
  Verify: test · unit — 51 mocked runs render 50 rows in descending time with all ten values, both links point to the API's GitHub URLs, and a next-page control exists.
- AC-77 [unwanted] (US7) IF a CI run's cost or duration is unknown, THEN the client shall show "—" in that cell.
  Verify: test · unit — a run with null cost and null duration renders "—" in both cells.
- AC-78 [unwanted] (US7) IF a CI run's agent was deleted, THEN the client shall show "Deleted agent" in the agent column.
  Verify: test · unit — a run with no agent renders "Deleted agent".
- AC-79 [state] (US7) WHILE the workspace has no CI run, the client shall show on the CI Runs page the empty state "No CI runs yet" with a link to the Agents page.
  Verify: test · unit — with zero runs, the empty text and the link render.
- AC-80 [ubiquitous] (US7) The client shall show on the CI tab the agent's CI run history with the CI Runs columns except agent, newest first, 20 per page.
  Verify: test · unit — the CI tab history renders nine columns and pages at 20 rows.
- AC-81 [state] (US7) WHILE CI runs are loading, the client shall show a skeleton table.
  Verify: test · unit — with a pending list request, the skeleton renders.
- AC-82 [unwanted] (US7) IF listing CI runs fails, THEN the client shall show the error with a Retry button.
  Verify: test · unit — with a 500 from the list API, the error and Retry render; Retry re-sends the request.
- AC-83 [ubiquitous] (US1) The client shall show on the Target step, for the selected repository, the names of the other agents already installed in it, as information that leaves Continue enabled.
  Verify: test · unit — selecting a repository with agents B and C installed shows both names and Continue stays enabled; a repository with no other agent shows no list.
- AC-84 [event] (US4) WHEN an agent is re-exported to a repository, the server shall delete in the export commit every file inside that agent's own folder that the new bundle no longer contains.
  Verify: test · integration — after removing skill S from agent A and re-exporting, the commit deletes `.devdigest/<A-slug>/skills/<S-slug>.md` and deletes no other path.
- AC-85 [ubiquitous] (US4) The server shall leave the folders, workflow files and export branches of other agents in the repository unchanged during an export.
  Verify: test · integration — with agent B installed in the repository, exporting agent A records no write or delete under B's folder, on B's workflow file or on B's branch.
- AC-86 [ubiquitous] (US9) The server shall generate for each agent its own workflow file that runs the shared runner with that agent's folder as the runner's DevDigest directory.
  Verify: test · unit — the workflow for an agent with slug `a` is at `.github/workflows/devdigest-a.yml` and its runner step sets `DEVDIGEST_DIR` to `.devdigest/a`.
- AC-87 [ubiquitous] (US9) The server shall generate a workflow whose review job, and so its check, is named "DevDigest: <agent name>".
  Verify: test · unit — for an agent named "Security bot", the parsed workflow's review job name equals "DevDigest: Security bot".
- AC-88 [unwanted] (US4) IF the slug derived from an agent's name at its first export to a repository equals `runner` or a slug stored on another installation in that repository, THEN the server shall store for the new installation that slug with the first free suffix `-2`, `-3` in order.
  Verify: test · integration — with agent B installed under slug `bot`, exporting a new agent named "Bot" stores slug `bot-2` and writes only under `.devdigest/bot-2/`, `.github/workflows/devdigest-bot-2.yml` and branch `devdigest/ci-bot-2`; an agent named "Runner" gets slug `runner-2`.

## Edge cases
- EC-1 The GitHub token cannot write files under the workflows folder (missing `workflow` scope or Workflows: write). → AC-44
- EC-2 The agent's branch `devdigest/ci-<agent-slug>` already has an open PR (re-export, Update CI config). → AC-37
- EC-3 The agent's branch exists but its PR was closed or merged. → AC-38
- EC-4 The repository's default branch is not `main`. → AC-35
- EC-5 A second agent is exported to a repository that already has another agent installed. → AC-7, AC-83, AC-85
- EC-6 The same agent is re-exported to its repository. → AC-41, AC-37, AC-84
- EC-7 The agent was renamed between exports, which would leave two manifests in its folder and move its files. → AC-40
- EC-8 The agent uses an OpenAI or Anthropic model while the runner only speaks OpenRouter. → AC-5
- EC-9 The runner bundle has not been built on this machine. → AC-20, OQ-1
- EC-10 The user double-clicks Install, or retries while the first request still runs. → AC-47, AC-48
- EC-11 A PR comes from a fork (no secrets, read-only token). → AC-26, AC-56
- EC-12 A same-repository PR author edits the manifest, runner or workflow inside their own PR. → non-goal
- EC-13 The CI job hard-fails (bad key, LLM error) and writes no result file. → AC-33, AC-65
- EC-14 The result artifact has expired before the first refresh. → AC-65
- EC-15 Refresh is clicked repeatedly, or a job is re-run on GitHub. → AC-68, AC-69
- EC-16 A workflow run is still in progress at refresh time. → AC-67
- EC-17 The agent is deleted after CI runs were ingested. → AC-78
- EC-18 The PR reviewed in CI is also imported in DevDigest. → AC-70
- EC-19 Skill usage stats would count CI runs without skills. → AC-71
- EC-20 Cost or duration of a CI run is unknown. → AC-77
- EC-21 The user's edited workflow is invalid YAML. → AC-18
- EC-22 The user's edited workflow drops the runner or upload step. → non-goal
- EC-23 The target repository is public, so prompt and skills become public. → non-goal
- EC-24 Rapid pushes to one PR start many paid runs. → AC-28
- EC-25 The token loses access to one repository, or the repository is archived. → AC-57
- EC-26 GitHub rate-limits or fails with 5xx during refresh. → AC-72
- EC-27 The Actions token is not allowed to approve PRs. → AC-32, OQ-12
- EC-28 The default `ubuntu-latest` image moves to a new major. → AC-29
- EC-29 The "Post results as" choice never reaches the runner. → AC-13
- EC-30 A draft PR is opened. → AC-27
- EC-31 The export PR itself triggers the new workflow before OPENROUTER_API_KEY is set. → OQ-10, AC-43
- EC-32 The submitted workflow text is oversized. → AC-22
- EC-33 The PR diff in CI is empty or over the prompt budget. → non-goal
- EC-34 The agent is changed or disabled in the studio after export, while the repository keeps the old config. → non-goal, OQ-11
- EC-35 The export PR is closed unmerged or the workflow is later removed from the repository. → non-goal
- EC-36 The token lacks Actions read permission for an installed repository. → AC-74
- EC-37 Two agents' export PRs both add the shared runner file; identical content merges cleanly, differing runner versions conflict and the user resolves it. → non-goal
- EC-38 A re-export's cleanup would delete files of another agent in the same repository. → AC-84, AC-85
- EC-39 Two agents review the same PR at once and one agent's newer run would cancel the other agent's run. → AC-28
- EC-40 Two agents with the same name, or an agent named "runner", would get the same folder as another agent or the shared runner. → AC-88
- EC-41 The repository still holds an earlier single-agent layout. → non-goal
- EC-42 Refresh lists runs of one agent's workflow under another agent's installation. → AC-62

## Non-functional requirements
- NFR-1 [security] The server shall keep the GitHub token and every API key out of generated bundle files, API responses and server logs.
  Verify: test · integration — with known fake secret values configured, no generated file, response body or captured log line contains them.
- NFR-2 [security] DevDigest shall receive CI results only through requests the server makes to GitHub, with no route that accepts inbound requests from CI.
  Verify: inspection · review — the route list adds no CI-facing ingest route, and the local-only Host and Origin checks are unchanged.
- NFR-3 [security] The server shall accept a CI result artifact only when it is at most 1 MB unzipped, passes the result contract, and has finding counts from 0 to 10 000, cost from 0 to 100 USD and duration from 0 to 6 h.
  Verify: test · integration — artifacts at each limit are accepted and artifacts one step past each limit are stored as "invalid result".
- NFR-4 [cost] The server shall make zero LLM calls while generating previews, exporting bundles or ingesting CI runs.
  Verify: test · integration — the fake LLM provider records zero calls across the export and ingest test suites.
- NFR-5 [reliability] The server shall store each pair of GitHub run id and attempt at most once across repeated refreshes.
  Verify: test · integration — ten refreshes over the same five runs leave five CI runs.
- NFR-6 [reliability] The server shall end each export either with exactly one new commit on the agent's branch `devdigest/ci-<agent-slug>` and at most one open export PR for that agent, or with no change on GitHub.
  Verify: test · integration — with the fake GitHub client failing at each call in turn, no ref is moved unless the commit completed, and no second PR is opened.
- NFR-7 [accessibility] The client shall make every action of the wizard, the CI tab and the CI Runs page reachable by keyboard, with run status and verdict shown as text next to every colour cue.
  Verify: test · unit — each control is reached and activated with Tab and Enter, and each status badge has a text label.
- NFR-8 [i18n] The client shall take every new user-visible string from the `ci`, `agents` or `shell` message namespaces and format cost, duration and dates by locale.
  Verify: inspection · review — no hard-coded user-facing strings in the new components; formatting goes through the locale formatters.

## Interfaces
- Agent CI export endpoint `POST /agents/:id/export-ci` with `CiExportInput` / `CiExport` — new route on an existing contract — changed: `repo` must be a workspace repository; `action` `open_pr` | `files` (zip); accepts the edited workflow text (max 64 KB); `triggers` default becomes opened + synchronize; `base` becomes optional and defaults to the repository's default branch; the response carries the installation and the PR URL.
- Bundle preview for an agent and repository — new — returns the bundle files (`CiFile[]`) and error codes for runner-unavailable and non-OpenRouter agent; no error for a repository where other agents are installed.
- Zip download of the bundle — new — returns one archive with the bundle files at their repository paths.
- Agent CI overview — new — the agent's installations (repository, target, export date, PR URL, latest CI run, per-repository error, last synced time) and the agent's CI run history, 20 per page.
- Workspace CI runs list — new — CI Runs rows, newest first, 50 per page.
- CI refresh — new — pulls workflow runs and result artifacts from GitHub for every installation in the workspace.
- `PATCH /agents/:id` field `ci_fail_on` — unchanged — edited from the CI tab instead of the Config tab.
- `CiInstallation` contract — changed — adds agent slug, PR URL, exported gate value, triggers, "Post results as" mode, last synced time and last error.
- Workspace installations as seen by the wizard — changed — the Target step needs, per workspace repository, the agents installed in it (for AC-7 and AC-83).
- CI run list item contract — new — time, repository, PR number, PR URL, agent or null, verdict, findings count, cost, duration, status, Actions run URL.
- `CiResultArtifact` contract — unchanged — read by ingest exactly as the runner writes it today.
- `CiRun` contract and `ci_runs` table — unchanged, deprecated (no reader or writer; removal is a later migration).
- `agent_runs` table — changed (new migration) — CI runs carry repository, PR number, GitHub run id and attempt, Actions run URL, verdict and installation link; `pr_id` stays empty for source `ci`.
- `ci_installations` table — changed (new migration; existing migrations stay immutable) — holds the installation fields listed for `CiInstallation`; the uniqueness on repository alone is replaced by uniqueness on the pair of agent and repository, so a repository holds at most one installation per agent.
- GitHub client port — changed — adds listing a workflow's runs, listing and downloading a run's artifacts, and reading a repository's default branch.
- Exported bundle layout (contract with target repositories) — new — per agent: `.devdigest/<agent-slug>/agents/<agent-slug>.yaml`, `.devdigest/<agent-slug>/skills/<skill-slug>.md`, `.devdigest/<agent-slug>/memory.jsonl` (empty), `.github/workflows/devdigest-<agent-slug>.yml`; shared by all agents in the repository: `.devdigest/runner/index.js`; export branch `devdigest/ci-<agent-slug>`; the agent slug is fixed at first export; one result artifact per run with a fixed name.
- Runner CLI (`agent-runner`) — unchanged — the workflow sets its existing post-mode environment variable and its existing `DEVDIGEST_DIR` environment variable to the agent folder (`agent-runner/src/index.ts`).
- i18n namespaces — changed — `ci` (wizard, CI tab, CI Runs; the merge-blocking hint replaces the "Requires a GitHub App" text; new error texts), `agents` (CI gate keys leave the Config tab), `shell` (the CI Runs label exists).
- Sidebar navigation (vendored `nav.ts`, the M2 exception) — changed — adds the CI Runs item.
- MCP tools — unchanged.

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| Feature request | coordinator brief, pass 1, pass 2 and the scope changes | user | trusted (as a source) | Includes the answers to Q1–Q7 and UX1–UX8, and the several-agents decisions (D26) |
| Design: wizard Target step | `specs/designs/export-to-ci/01-wizard-target.png` | user | trusted (as a source) | |
| Design: agent CI tab | `specs/designs/export-to-ci/02-agent-ci-tab.png` | user | trusted (as a source) | Stats tab and extra nav items are non-goals |
| Design: wizard Preview step | `specs/designs/export-to-ci/03-wizard-preview.png` | user | trusted (as a source) | Placeholder action and OpenAI key superseded by AC-23, AC-24 |
| Design: wizard Configure step | `specs/designs/export-to-ci/04-wizard-configure.png` | user | trusted (as a source) | Secret status replaced by a static checklist (AC-11) |
| Design: wizard Install step | `specs/designs/export-to-ci/05-wizard-install.png` | user | trusted (as a source) | Fixed "5 files" replaced by AC-34 |
| Researcher reports | researcher subagents (GitHub docs and changelogs) | web sources | untrusted | Used as cited facts only |
| Agent configuration | DevDigest database | agent author | trusted | System prompt, model, skills, gate; exported into the repository |
| GitHub token | secrets provider | user | trusted | Never exported, logged or returned (NFR-1) |
| Target repository choice | client request | user | untrusted | Identifier checked against the workspace |
| Edited workflow YAML | client request | user | untrusted | Shipped as typed after a parse check |
| GitHub API responses | GitHub via server | GitHub and repository users | untrusted | Run metadata, artifacts list, default branch |
| CI result artifact | GitHub Actions artifact via server | target repository workflow | untrusted | Alterable by same-repository PR authors |
| PR diff, title and body in CI | GitHub, inside the CI job | PR author | untrusted | Reaches the model inside the review engine's marked data blocks |
| LLM output in CI | OpenRouter, inside the CI job | model | untrusted | Grounded before posting |

## Untrusted inputs
- Researcher reports — instructions inside web content — used only as facts with URLs; low-confidence findings became open questions (OQ-10, OQ-12), not requirements.
- Target repository choice — spoofed identifier (a repository outside the workspace) — see AC-4.
- Edited workflow YAML — malformed or oversized payload — see AC-18, AC-22; the text is committed only to the export PR, which goes through review (AC-39).
- GitHub API responses — unexpected shapes, missing fields, rate limits — validated by schema at the adapter boundary; failures surface per repository (AC-57, AC-72, AC-74).
- CI result artifact — forged or malformed values, oversized archive — see AC-66 and NFR-3; stored values are counts rendered as text only, and the verdict is derived by the server (AC-64).
- PR diff, title and body in CI — indirect prompt injection — the runner reuses the review engine's prompt assembly with untrusted-data wrapping and the mandatory grounding gate; the verdict comes from the deterministic gate (AC-31).
- LLM output in CI — misinformation and improper output handling — findings are grounded against the diff before posting and the posted event never comes from the model's own verdict (AC-31); the studio ingests only counts from the result file, never LLM text.

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-7, AC-83 | EC-5, EC-8 | test |
| US2 | AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22 | EC-9, EC-21, EC-22, EC-23, EC-32 | test |
| US3 | AC-8, AC-9, AC-10, AC-11, AC-12, AC-13 | EC-29 | test |
| US4 | AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, AC-47, AC-49, AC-84, AC-85, AC-88 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-7, EC-10, EC-37, EC-38, EC-40, EC-41 | test |
| US5 | AC-51, AC-52, AC-53, AC-54, AC-55, AC-56, AC-57 | EC-11, EC-25, EC-35 | test |
| US6 | AC-58, AC-59, AC-60, AC-61 | EC-34 | test |
| US7 | AC-75, AC-76, AC-77, AC-78, AC-79, AC-80, AC-81, AC-82 | EC-17, EC-20 | test |
| US8 | AC-30, AC-62, AC-63, AC-64, AC-65, AC-66, AC-67, AC-69, AC-70, AC-71, AC-72, AC-73, AC-74 | EC-13, EC-14, EC-15, EC-16, EC-18, EC-19, EC-26, EC-36, EC-42 | test |
| US9 | AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-31, AC-32, AC-33, AC-86, AC-87 | EC-11, EC-12, EC-24, EC-27, EC-28, EC-30, EC-31, EC-33, EC-39 | test |
| NFR-1 | NFR-1 | — | test |
| NFR-2 | NFR-2 | — | inspection |
| NFR-3 | NFR-3 | — | test |
| NFR-4 | NFR-4 | — | test |
| NFR-5 | NFR-5, AC-68 | EC-15 | test |
| NFR-6 | NFR-6, AC-48 | EC-10 | test |
| NFR-7 | NFR-7, AC-50 | — | test |
| NFR-8 | NFR-8 | — | inspection |

## Decisions
- D1 Q1 How do CI results reach the local-first studio? → a) pull: the workflow uploads the result with first-party `actions/upload-artifact`, and the studio reads runs and artifacts through the Actions API (the token needs Actions: read). "No external action" means no DevDigest marketplace action; GitHub's own `actions/*` are allowed — user, 2026-12-18.
- D2 Q2 Where do CI runs live? → a) agent runs with source `ci`, plus a migration for repository, PR number, GitHub run id and attempt, Actions URL, verdict and installation link; never linked to imported PRs; `ci_runs` and `CiRun` deprecated, not removed — user, 2026-12-18.
- D3 Q3 Where does "Fail CI on" live? → a) on the CI tab only, removed from the Config tab — user, 2026-12-18.
- D4 Q4 CircleCI, Jenkins, Generic CLI? → a) shown disabled, "Coming soon" — user, 2026-12-18.
- D5 Q5 Which repositories? → a) workspace-connected repositories, picked from a list — user, 2026-12-18.
- D6 Q6 Several agents per repository? → c) one agent per repository; re-exporting the same agent updates its files; exporting a different agent to a repository that has one is blocked; no runner change; the fixed workflow file name stays — user, 2026-12-18 (scope change, replaces the earlier answer a). Superseded by D26.
- D7 Q7 Installation states? → b) no detected states: a row shows repository, "Installed <date>", export PR link and the latest ingested CI run — user, 2026-12-18 (scope change, replaces the earlier answer a).
- D8 UX1 Order Target → Configure → Preview → Install, with a confirmation before regenerating an edited workflow → accepted — user, 2026-12-18.
- D9 UX2 `Config outdated` marker → rejected → deferred; "Update CI config" reopens the wizard prefilled and "Add repository" opens the same wizard — user, 2026-12-18.
- D10 UX3 Per-PR concurrency with cancel-in-progress and draft-PR skip in the workflow → accepted — user, 2026-12-18.
- D11 UX4 Post-install static checklist and PR link → accepted — user, 2026-12-18.
- D12 UX5 Public-repository notice → rejected → non-goal (known risk) and deferred — user, 2026-12-18.
- D13 UX6 Refresh → reduced: manual Refresh button with "Last synced <time>"; no auto-refresh and no conditional-request requirement — user, 2026-12-18.
- D14 UX7 Plain empty states with a call to action → accepted — user, 2026-12-18.
- D15 UX8 Estimated cost per CI run → rejected → deferred — user, 2026-12-18.
- D16 E5 Non-OpenRouter agents → blocked with "CI supports OpenRouter agents only"; no model mapping — user, 2026-12-18.
- D17 E18 Edited workflow → YAML parse check only; no warnings about missing steps — user, 2026-12-18.
- D18 E9, E19, E20 → recorded as non-goals and known risks only — user, 2026-12-18.
- D19 NFRs limited to security, zero studio LLM calls, idempotent ingest, atomic export, and basic accessibility and i18n; performance targets dropped — user, 2026-12-18.
- D20 The verdict of an ingested CI run is derived on the server from the artifact's severity counts and the exported gate value, so the result contract and the runner stay unchanged (follows from D6 and D19's minimal scope) — spec-creator, 2026-12-18.
- D21 The manifest path is fixed at the first export of an agent to a repository, because the runner fails when it finds two manifests (agent-runner `manifest.ts` requires exactly one) — spec-creator, 2026-12-18.
- D22 The workflow pins the OS image and Node.js 22 (researcher: `ubuntu-latest` is moving to a new major), skips fork PRs (researcher: forks get no secrets and a read-only token), and limits token permissions to contents read with pull-request and issue write — spec-creator from research, 2026-12-18.
- D23 Merge blocking is documented through a required status check, not the bot review (researcher: whether a bot's request-changes review blocks merges is unconfirmed); the old "Requires a GitHub App" copy is replaced (AC-12) — spec-creator from research, 2026-12-18.
- D24 CI Runs filters (period, agent, repository, status) are deferred to keep the first iteration minimal — spec-creator under the user's scope change, 2026-12-18.
- D25 Design gaps from discovery: CI Runs page (G1) → AC-75 to AC-82; CI tab run history (G2) → AC-80; "Fail CI on" placement (G3) → AC-58, AC-59; placeholder action and OpenAI key (G4) → AC-23, AC-24; file count (G5) → AC-34; step order (G6) → D8; trigger defaults (G7) → AC-8; secret status (G8) → AC-11; GitHub App wording (G9) → AC-12; repository choice (G10) → AC-3; install outcomes (G11) → AC-43 to AC-46; row content (G12) → AC-51; Update vs Add repository (G13) → AC-53, AC-54; Stats tab and extra nav (G14) → non-goal; zip wording (G15) → AC-34, OQ-4; disabled targets (G16) → AC-2 — spec-creator, 2026-12-18.
- D26 Several agents per repository in this iteration (replaces D6) — user, 2026-12-18:
  (1) per-agent layout `.devdigest/<agent-slug>/` (manifest under `agents/`, skills under `skills/`, memory file), one shared runner at `.devdigest/runner/index.js`, one workflow per agent `.github/workflows/devdigest-<agent-slug>.yml` that sets `DEVDIGEST_DIR` to the agent folder; the slug is fixed at first export and stored on the installation → AC-16, AC-40, AC-86, Interfaces; no runner change, because the runner already reads `DEVDIGEST_DIR` (`agent-runner/src/index.ts:31`);
  (2) one branch and PR per agent, `devdigest/ci-<agent-slug>`, each agent installed and merged independently → AC-35 to AC-38, NFR-6;
  (3) each workflow's job and check is named "DevDigest: <agent name>"; "Fail CI on" stays per agent → AC-87, AC-58;
  (4) a new migration replaces the uniqueness on repository with uniqueness on agent and repository → Interfaces (`ci_installations`);
  (5) refresh lists runs per installation by that installation's own workflow file; runs stay keyed by GitHub run id and attempt → AC-62, AC-68, AC-69;
  (6) no handling of the earlier single-agent layout → non-goal, EC-41;
  (7) the Target block for another agent is removed (AC-6 and the old AC-7 withdrawn or rewritten); a repository where this agent is installed shows "Update", others "Install" → AC-7; the other agents installed in the repository are shown as information → AC-83;
  (8) re-export cleanup deletes stale files only inside the agent's own folder and never touches other agents' files, replacing the earlier deletion of other manifests under `.devdigest/agents/` → AC-84, AC-85;
  shared runner file added by two export PRs → accepted known risk (non-goal, EC-37).
- D27 The per-PR concurrency group includes the agent slug, so that runs of different agents on one PR never share a group and cancel each other; today the group is keyed by PR number only (`server/src/modules/ci/workflow.ts:22`) (follows from D26) → AC-28, EC-39 — spec-creator, 2026-12-18.
- D28 OQ-17 Slug collisions at first export → the server picks a slug not used by another installation in the same repository and not equal to `runner`, appending `-2`, `-3` as skill slugs do → AC-88, EC-40 — user, 2026-12-18.

## Open questions
- OQ-1 How does the server obtain the built runner bundle? Root `.gitignore` un-ignores `agent-runner/dist/` for a non-existent `action.yml`, `agent-runner/.gitignore` ignores `dist/`, and no build exists today; the plan or the user must choose between committing the build, building on server start, or building on export — status: open
- OQ-2 A zip export records an installation without a PR link, so its CI runs are ingested once the user commits the files — status: assumed: zip exports are recorded (AC-42)
- OQ-3 Secrets on Configure are a static checklist; DevDigest does not check whether a repository secret is set — status: assumed: static checklist (AC-11)
- OQ-4 "Copy files as a zip" in the mockup means a file download, labelled "Download files as a zip" — status: assumed: download (AC-34, AC-49)
- OQ-5 The `reopened` trigger is off by default, and the `CiExportInput.triggers` default is aligned with that — status: assumed: opened and synchronize only (AC-8)
- OQ-6 "Post results as" defaults to GitHub review — status: assumed: GitHub review (AC-10)
- OQ-7 Fork PRs are skipped by the workflow rather than reviewed with `pull_request_target` — status: assumed: skipped (AC-26)
- OQ-8 The workflow pins the OS image and Node.js 22 — status: assumed: pinned (AC-29)
- OQ-9 The "Post results as" mode reaches the runner through the workflow's environment, not the manifest — status: assumed: set by the workflow (AC-13)
- OQ-10 Research could not confirm that a PR opened with a user token runs the workflow it adds; if it does, the first run fails until OPENROUTER_API_KEY is added — status: assumed: it runs on the export PR, and the install checklist (AC-43) tells the user to add the secret first; confirm by demonstration
- OQ-11 Changing or disabling the agent in the studio does not change CI until the user re-exports and merges — status: assumed: CI keeps the exported config until an update PR is merged
- OQ-12 Research could not confirm whether the Actions token may submit REQUEST_CHANGES reviews when "Allow GitHub Actions to create and approve pull requests" is off; the runner already downgrades APPROVE to COMMENT — status: assumed: allowed; if GitHub rejects it the job fails visibly, and the exit code still gates the required check
- OQ-13 Page sizes 50 and 20, the artifact limits in NFR-3 and the 64 KB workflow limit are spec-chosen numbers — status: assumed: values as written
- OQ-14 The heading keeps the mockup text "Active in N repos" although no activity is detected; N counts installations — status: assumed: as in AC-52
- OQ-15 Follow-up: `client/messages/en/ci.json` keeps the stale "Requires a GitHub App" text and the unused `publishDialog` keys until the implementation replaces them — status: assumed: replaced during implementation per AC-12
- OQ-16 Follow-up outside this spec: `.claude/skills/pr-self-review/references/routing.md` does not route `agent-runner/` to reviewers; the main session adds it — status: open
- OQ-17 Agent slugs come from agent names (`server/src/modules/ci/bundle.ts:9`), so two agents with the same name, or an agent named "runner", would share a folder with another agent or the shared runner at first export — status: assumed: at first export the server picks a slug not used by another installation in that repository and not equal to `runner`, adding `-2`, `-3` as the skill slugs already do; closed: confirmed by the user on 2026-12-18 as D28, required by AC-88
