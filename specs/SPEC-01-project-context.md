# Spec: Project Context — attach repo Markdown documents to agents and skills
Spec ID: SPEC-01
Status: approved
Supersedes: none
Modules: server, client, reviewer-core
Milestone: M5
Related: specs/M2-skills.md, docs/agent-prompts/README.md
Approved: 2026-12-05

## Problem and user
Agent owners and skill authors want reviewer agents to judge a PR against the project's own written rules: specs,
architecture docs, incident insights. Today the only way is to paste that text into an agent's system prompt or a
skill body. Pasted text goes stale, has no token cost visible, and cannot be audited per run. The review engine
already has a `## Project context` prompt slot and the run trace already has a "Specs read" row, but nothing fills
them. With this feature, DevDigest finds the Markdown documents in the reviewed repo and shows them on a view-only
Project Context page. Users attach documents to an agent or a skill in order and see the token cost. Each run injects
the documents' current text as untrusted data, with no extra LLM call, and the run trace shows exactly what the model
received.

## Goals / Non-goals
### Goals
- G1 Users can see and read every Markdown document under the configured search roots of a repo, with its type and
  token size.
- G2 Users can attach an ordered set of documents to an agent or to a skill, and see the approximate token cost per
  prompt before running.
- G3 Every agent run injects the attached documents' current text as one untrusted `## Project context` block, with
  zero additional LLM calls.
- G4 The run trace shows which documents were read, their token sizes, which were skipped and why, and the full
  injected text.
- G5 Findings that rely on an attached document name that document's path.

### Non-goals
- Automatic or PR-content-based selection of relevant documents (a separate future feature).
- Editing documents in place, uploading files, and creating files or folders from the Project Context page. The clone
  is a read-only mirror that is reset on every resync, and writing back needs a git commit and push. In-place editing
  is a possible future feature.
- The coverage ring and chunk counts shown in the page design; the footer shows "tokens total" instead. No embedding, chunking or
  retrieval of documents is done.
- A UI-editable setting for the search roots. They are server configuration only.
- Reading documents from the PR's head version, or from a folder outside the reviewed repo.
- Creating a new agent or skill version when only attachments change.
- Including attachments in plugin export/import and in CI runner configs.
- New MCP tools for project context.
- Redacting secrets from document text before it is sent to the LLM provider.
- Seeded attachments for the built-in agents.
- Removing attachments when a repo is removed from the workspace. Paths stay attached and are skipped when absent.
- A structured document-reference field on findings. The citation is in the rationale text.
- Re-syncing the clone from GitHub from the Project Context page. Refresh rescans the clone as last synced.

## Glossary
- **Agent** — a reviewer agent in the DevDigest product, never a Claude Code subagent.
- **Document** — a Markdown (`.md`) file in a repo's clone whose repo-relative path matches a search root.
- **Search roots** — the server-configured glob patterns that select documents. Default
  `**/{specs,docs,insights}/**/*.md`.
- **Document type** — `specs`, `docs` or `insights`, taken from the search-root folder name in the document's path.
- **Attachment** — a repo-relative document path stored on an agent or a skill, with an order. It holds the path,
  never the text.
- **Effective skill** — a skill that is enabled globally and enabled on the agent's link (`specs/M2-skills.md`).
- **Inherited document** — a document attached to one of an agent's effective skills.
- **Project-context block** — the single `## Project context` section of a run's prompt that holds the injected
  documents.
- **Clone** — the server's read-only checkout of a repo's default branch, as last synced.
- **Token count** — the server tokenizer's count for a text (the same tokenizer used for skill tokens).

## User stories
- US1 As an agent owner, I want to see every Markdown document DevDigest found in a repo, with its type and token size, and read it, so that I know which project rules are available as context.
- US2 As an agent owner, I want to attach and order documents on an agent and see the approximate token cost, so that its reviews check PRs against my project rules.
- US3 As a skill author, I want to attach documents to a skill, so that every agent using the skill inherits them.
- US4 As a reviewer, I want each run to inject the current text of the attached documents as untrusted data, so that findings are grounded in project rules without extra LLM calls.
- US5 As a reviewer, I want the run trace to list the documents read with their token sizes and show the full injected text, so that I can audit what the model saw.
- US6 As an agent owner, I want a finding to name the document it relies on, so that I can trace the finding to the rule it enforces.

## Acceptance criteria (EARS)
- AC-1 [event] (US1) WHEN the client requests the document list of a repo, the server shall return every `.md` file in that repo's clone whose repo-relative path matches the configured search roots, each with its path, document type, size in bytes, and token count.
  Verify: test · integration — on a fixture clone, `GET /repos/:id/context` returns exactly the matching `.md` paths, each with `type`, `size` and `tokens`
- AC-2 [ubiquitous] (US1) The server shall exclude files under `node_modules/` and `.git/` directories from the document list.
  Verify: test · integration — a fixture clone with `node_modules/x/docs/a.md` and `.git/specs/b.md` returns neither path
- AC-3 [ubiquitous] (US1) The server shall include documents inside dot-directories whose path matches a search root, such as `.devdigest/specs/public-api.md`.
  Verify: test · integration — `.devdigest/specs/public-api.md` in the fixture clone appears in the list
- AC-4 [ubiquitous] (US1) The server shall set a document's type to the name of the folder segment nearest to the file that equals `specs`, `docs` or `insights`, and to `docs` when no segment equals one of them.
  Verify: test · unit — `docs/specs/a.md` → `specs`, `insights/x.md` → `insights`, `guide/readme.md` matched by a custom root → `docs`
- AC-5 [unwanted] (US1) IF a matching file is not valid UTF-8 text or is larger than 1 MB, THEN the server shall list it marked as not readable with a null token count.
  Verify: test · integration — a binary `.md` and a 2 MB `.md` in the fixture clone are listed with `readable: false` and `tokens: null`
- AC-6 [unwanted] (US1) IF more than 2,000 files match the search roots, THEN the server shall return the first 2,000 paths in path order with a flag that the list is truncated.
  Verify: test · integration — a fixture clone with 2,001 matching files returns 2,000 items and `truncated: true`
- AC-7 [unwanted] (US1) IF the configured search roots hold an empty pattern, an absolute path, or a `..` segment, THEN the server shall refuse to start with an error that names the search-roots setting.
  Verify: test · unit — loading the config with `/etc/**/*.md` fails with a message naming the setting
- AC-8 [unwanted] (US1) IF the repo has no clone on disk, THEN the server shall respond to the document-list request with status 409 and error code `REPO_NOT_CLONED`.
  Verify: test · integration — a repo row with a null clone path returns 409 `REPO_NOT_CLONED`
- AC-9 [unwanted] (US1, US2, US3) IF a project-context request names a repo, agent or skill outside the caller's workspace, THEN the server shall respond with status 404.
  Verify: test · integration — ids from another workspace return 404 on the list, document, agent-attachment and skill-attachment routes
- AC-10 [event] (US1) WHEN the client requests one document by its repo-relative path, the server shall return the full text of that document from the repo's clone.
  Verify: test · integration — `GET /repos/:id/context/file?path=specs/public-api.md` returns the fixture file's exact text
- AC-11 [unwanted] (US1) IF a document request names a path that is not in the repo's document list, contains a `..` segment, or resolves outside the clone through a symlink, THEN the server shall respond with status 404 without returning file content.
  Verify: test · integration — `../../.env`, `src/app.ts` and a symlink pointing outside the clone each return 404 with no file text in the body
- AC-12 [ubiquitous] (US1) The client shall show a "Project Context" item in the sidebar's WORKSPACE group that opens the Project Context page of the active repo.
  Verify: test · unit — the sidebar renders the item and its link targets `/repos/<activeRepoId>/context`
- AC-13 [event] (US1) WHEN the user opens the Project Context page, the client shall show the repo's documents grouped by folder, each with its path, a type badge, and its token count.
  Verify: test · unit — with a mocked list, the page renders folder groups, paths, `specs`/`docs`/`insights` badges and token counts
- AC-14 [event] (US1) WHEN the user types in the page's search field, the client shall show only the documents whose path contains the typed text, ignoring letter case.
  Verify: test · unit — typing `API` leaves `specs/public-api.md` and hides `docs/deployment.md`
- AC-15 [event] (US1) WHEN the user selects a document on the page, the client shall show the document's text rendered as Markdown in the preview pane.
  Verify: test · unit — selecting a document renders its `## Goals` heading as a heading element
- AC-16 [event] (US1) WHEN the user clicks Refresh on the page, the client shall request a new document list from the server and show the result.
  Verify: test · unit — clicking Refresh triggers a second list request and renders the newly returned path
- AC-17 [ubiquitous] (US1) The client shall show "Used by N agents" for the selected document, where N is the number of agents that receive the document directly or through an effective skill.
  Verify: test · integration — with one direct agent attachment and one agent inheriting via an effective skill, the list reports 2 for that document, and the client renders "Used by 2 agents"
- AC-18 [ubiquitous] (US1) The client shall show the active search roots read-only on the Project Context page.
  Verify: test · unit — the page renders the root patterns returned by the server and offers no control to edit them
- AC-19 [unwanted] (US1) IF the server reports that the repo is not cloned, THEN the client shall show an empty state saying the repository has not been cloned yet.
  Verify: test · unit — a mocked 409 `REPO_NOT_CLONED` renders the not-cloned empty state
- AC-20 [unwanted] (US1) IF the repo has a clone but no document matches the search roots, THEN the client shall show an empty state that names the active search roots.
  Verify: test · unit — an empty list renders the empty state with the root patterns
- AC-21 [unwanted] (US1) IF loading the document list fails, THEN the client shall show the message "Couldn't load specs" with a Retry button.
  Verify: test · unit — a mocked 500 renders the message, and clicking Retry sends the request again
- AC-22 [unwanted] (US1, US2, US3) IF a document is marked as not readable, THEN the client shall show a "not readable" badge on its row with its attach checkbox disabled.
  Verify: test · unit — a row with `readable: false` shows the badge and a disabled checkbox
- AC-23 [unwanted] (US1) IF the server reports the document list as truncated, THEN the client shall show a notice that only the first 2,000 documents are listed.
  Verify: test · unit — a mocked `truncated: true` renders the notice
- AC-24 [event] (US2) WHEN the user opens an agent's Context tab, the client shall list the active repo's documents with the agent's attached documents first in their saved order, followed by unattached documents in path order.
  Verify: test · unit — with attachments `[b.md, a.md]` and a third document `c.md`, rows render in the order b, a, c
- AC-25 [ubiquitous] (US2, US3) The client shall show on each Context-tab row a drag handle, an attach checkbox, the file name, its folder, its type badge, and a Preview action.
  Verify: test · unit — each row exposes the handle, checkbox, name, folder, badge and Preview button
- AC-26 [ubiquitous] (US2) The client shall show in the agent's Context tab header the count "N of M attached", where N is the number of checked documents and M the number of listed documents.
  Verify: test · unit — checking a second document changes the header from "1 of 7 attached" to "2 of 7 attached"
- AC-27 [event] (US2, US3) WHEN the user types in a Context tab's filter field, the client shall show only the rows whose path contains the typed text, ignoring letter case.
  Verify: test · unit — typing `rate` leaves only `rate-limiting.md`
- AC-28 [event] (US2, US3) WHEN the user drags a row by its handle to a new position, the client shall show the rows in the new order.
  Verify: test · unit — a drag-and-drop of row 2 above row 1 renders them swapped
- AC-29 [event] (US2, US3, NFR-8) WHEN a row's Move up or Move down control is activated from the keyboard, the client shall move that row one position in the indicated direction.
  Verify: test · unit — focusing row 2's Move up control and pressing Enter puts it first
- AC-30 [event] (US2) WHEN the user clicks Save in an agent's Context tab, the server shall store the checked document paths as the agent's attachments in the shown order, replacing the previous set.
  Verify: test · integration — `PUT /agents/:id/context` with `[b.md, a.md]` followed by `GET` returns `[b.md, a.md]`
- AC-31 [ubiquitous] (US2) The client shall show in the agent's Context tab the estimate "≈ N tokens", where N is the sum of the token counts of the checked documents and the inherited documents, counting each path once.
  Verify: test · unit — checked docs of 120 and 197 tokens plus an inherited 120-token duplicate render "≈ 317 tokens"
- AC-32 [optional] (US2) WHERE the agent's review strategy is map-reduce or auto, the client shall show next to the token estimate a note that the documents are sent once per chunk.
  Verify: test · unit — an agent with strategy `map-reduce` renders the per-chunk note, and a `single-pass` agent does not
- AC-33 [ubiquitous] (US2) The client shall show in the agent's Context tab the notice that the documents are injected as an untrusted `## Project context` block into every run and that their text is sent to the agent's LLM provider.
  Verify: test · unit — the tab renders the notice text from the i18n messages
- AC-34 [ubiquitous] (US2) The client shall list in the agent's Context tab the inherited documents as read-only rows, each labelled with the name of the skill it comes from.
  Verify: test · unit — an inherited `public-api.md` renders without a checkbox and with the label "via pr-quality-rubric"
- AC-35 [unwanted] (US2, US3) IF an attached path is not in the active repo's document list, THEN the client shall show that path with a "missing" badge and a Remove action.
  Verify: test · unit — an attachment `specs/old.md` absent from the list renders the badge, and Remove takes it out of the unsaved selection
- AC-36 [event] (US1, US2, US3) WHEN the user clicks Preview on a Context-tab row, the client shall open a side drawer that shows the document rendered as Markdown with its token count.
  Verify: test · unit — clicking Preview opens the drawer with the rendered heading and the token count
- AC-37 [unwanted] (US2, US3, NFR-6) IF a listed document's token count exceeds 8,000, THEN the client shall show on its row a badge saying it will be truncated to 8,000 tokens.
  Verify: test · unit — a row with 9,500 tokens shows the truncation badge
- AC-38 [unwanted] (US2, NFR-6) IF the agent's token estimate exceeds 24,000 tokens, THEN the client shall show a warning that names the documents that will be dropped at run time.
  Verify: test · unit — three checked docs of 8,000 tokens produce no warning; checking a fourth 8,000-token doc shows the warning naming that fourth doc
- AC-39 [unwanted] (US2, US3) IF no repo is active, THEN the client shall show only the saved attachment paths in the Context tab, with a hint to select a repo to browse documents.
  Verify: test · unit — with no active repo, the tab renders the saved paths and the hint
- AC-40 [unwanted] (US2, US3) IF saving attachments fails, THEN the client shall keep the unsaved selection on screen and show the error message with a Retry action.
  Verify: test · unit — a mocked failed save keeps the checked rows and renders the error with Retry
- AC-41 [unwanted] (US2, US3) IF an attachment save request holds more than 50 paths, or a path that is absolute, contains a `..` segment, does not end in `.md`, or is longer than 500 characters, THEN the server shall respond with status 422 and store nothing.
  Verify: test · integration — each invalid body returns 422, and a following `GET` returns the previous attachments
- AC-42 [ubiquitous] (US2, US3) The server shall keep an agent's or skill's version number unchanged when only its attachments are saved.
  Verify: test · integration — saving attachments leaves `version` of the agent and of the skill as before
- AC-43 [event] (US2, US3) WHEN an agent or a skill is deleted, the server shall delete that agent's or skill's attachments.
  Verify: test · integration — after deleting a skill, no agent's inherited documents include its attachments
- AC-44 [event] (US3) WHEN the user opens a skill's Context tab, the client shall show the heading "Project context to use" with an "N attached" count above the active repo's documents, attached documents first in their saved order.
  Verify: test · unit — a skill with one attachment renders the heading, "1 attached", and that document first
- AC-45 [event] (US3) WHEN the user clicks Save in a skill's Context tab, the server shall store the checked document paths as the skill's attachments in the shown order, replacing the previous set.
  Verify: test · integration — `PUT /skills/:id/context` with `[a.md]` followed by `GET` returns `[a.md]`
- AC-46 [ubiquitous] (US3) The client shall show in the skill's Context tab a "Serializes as" preview made of the line `## Project context` followed by one `- <path>` line per checked document in order.
  Verify: test · unit — checking `specs/public-api.md` renders `## Project context` and `- specs/public-api.md`
- AC-47 [ubiquitous] (US3) The client shall show in the skill's Context tab the notice that every agent using this skill inherits these documents.
  Verify: test · unit — the tab renders the notice text from the i18n messages
- AC-48 [event] (US4) WHEN an agent run prepares its prompt, the server shall read the current text of each document of the run from the PR repo's clone, which holds the default branch as last synced.
  Verify: test · integration — after changing an attached file in the fixture clone between two runs, the second run's prompt holds the new text
- AC-49 [ubiquitous] (US4) The server shall order a run's documents as the agent's attachments in saved order, followed by the attachments of each effective skill in skill link order and then in that skill's saved order.
  Verify: test · integration — `MockLLMProvider.calls` shows agent docs before skill docs, in the stored orders
- AC-50 [ubiquitous] (US4) The server shall include each document path at most once per run, at the position of its first occurrence.
  Verify: test · integration — a path attached to the agent and to a skill appears once in the prompt, at the agent's position
- AC-51 [ubiquitous] (US4) The server shall take inherited documents only from the agent's effective skills.
  Verify: test · integration — documents of a skill disabled globally, and of a skill disabled on the agent link, are absent from the prompt
- AC-52 [ubiquitous] (US4) The review engine shall place all documents of a run in one `## Project context` section of the user message, each inside its own untrusted block labelled with the document's path.
  Verify: test · unit — the assembled user message holds one `## Project context` heading and one `<untrusted source="specs/public-api.md">` block per document
- AC-53 [ubiquitous] (US4) The review engine shall escape double-quote, `<` and `>` characters of a document path before it uses the path as a block label.
  Verify: test · unit — the path `specs/a"><x.md` produces a label with no unescaped `"`, `<` or `>`
- AC-54 [optional] (US6) WHERE a run has at least one project-context document, the review engine shall add to the system message a trusted rule that asks the model to name the document path in a finding's rationale when the finding relies on that document.
  Verify: test · unit — with one document the system message holds the rule, and with none it does not
- AC-55 [ubiquitous] (US4) The review engine shall produce messages identical to those of a run without project context when a run has no project-context documents.
  Verify: test · unit — `assemblePrompt` output with an empty document list equals the output with the documents input omitted
- AC-56 [optional] (US4) WHERE the agent has repo intel turned off, the server shall inject the agent's project-context documents.
  Verify: test · integration — an agent with repo intel off still sends `## Project context` with its attached document
- AC-57 [unwanted] (US4) IF an attached document is missing from the PR repo's clone, is not readable, or resolves outside the clone, THEN the server shall skip that document and continue the run.
  Verify: test · integration — a run with one missing and one present attachment finishes `done` with only the present document in the prompt
- AC-58 [unwanted] (US4) IF the PR repo has no clone on disk, THEN the server shall run the review without a project-context block.
  Verify: test · integration — a repo with a null clone path finishes `done`, and the prompt holds no `## Project context`
- AC-59 [unwanted] (US4, NFR-6) IF a run document exceeds 8,000 tokens, THEN the server shall truncate its text to 8,000 tokens and append a truncation notice inside its block.
  Verify: test · integration — a 9,500-token fixture document is sent as 8,000 tokens plus the notice
- AC-60 [unwanted] (US4, NFR-6) IF the project-context block with the next document added exceeds 24,000 tokens, THEN the server shall leave out that document and every document after it.
  Verify: test · integration — four 8,000-token documents produce a block with the first three only
- AC-61 [state] (US4) WHILE an agent run is in progress, the server shall use the attachments and document text read when the run prepared its prompt.
  Verify: test · integration — saving new attachments during a run with a delayed mock LLM leaves that run's prompt and trace unchanged
- AC-62 [event] (US5) WHEN an agent run finishes with status done, the server shall record in the run trace the paths of the injected documents in prompt order.
  Verify: test · integration — the trace's `specs_read` equals the injected paths in order
- AC-63 [event] (US5) WHEN an agent run finishes with status done, the server shall record in the run trace the token count of each injected document.
  Verify: test · integration — the trace lists each injected path with its token count
- AC-64 [event] (US5) WHEN an agent run finishes with status done, the server shall record in the run trace the token count of the whole project-context block per prompt.
  Verify: test · integration — the trace's project-context token field equals the tokenizer count of `prompt_assembly.specs`
- AC-65 [event] (US5) WHEN an agent run finishes with status done, the server shall record in the run trace every skipped, truncated or left-out document with its reason (`missing`, `not_readable`, `not_cloned`, `truncated`, `over_limit`).
  Verify: test · integration — a run with a missing doc and an over-limit doc stores both with reasons `missing` and `over_limit`
- AC-66 [event] (US5, NFR-9) WHEN an agent run with at least one attachment prepares its prompt, the server shall write one Live Log line with the number of injected documents, their total tokens, and each skipped document with its reason.
  Verify: test · integration — the persisted run log holds exactly one `project context:` line with the counts and the skipped path
- AC-67 [ubiquitous] (US5) The client shall show in the trace's Configuration row "Specs read" each injected document path with its token count.
  Verify: test · unit — a trace with two documents renders both paths with their token counts
- AC-68 [ubiquitous] (US5) The client shall show in the trace's Configuration section each skipped, truncated or left-out document with its reason.
  Verify: test · unit — a trace with a `missing` document renders its path and the reason text
- AC-69 [ubiquitous] (US5) The client shall show in the trace's Prompt assembly a row labelled "Project context — attached specs (untrusted)" whose expand and copy actions give the full injected block text.
  Verify: test · unit — the row renders with the label, expand shows the block text, and copy puts that text on the clipboard
- AC-70 [unwanted] (US5, NFR-10) IF a trace has no document token counts, THEN the client shall show "—" in place of each token count.
  Verify: test · unit — a trace fixture without the new fields renders "—"
- AC-71 [unwanted] (US5) IF an agent run fails or is cancelled, THEN the server shall store in its trace an empty document list with null project-context token counts.
  Verify: test · integration — a failed run's trace has `specs_read: []` and null token fields
- AC-72 [event] (US6) WHEN the user attaches a document stating "module api/ does not import db/ directly" to an agent and runs that agent on a PR in which a file under `api/` imports from `db/`, DevDigest shall show a finding whose rationale names the attached document's path.
  Verify: demonstration · manual — with a real LLM key, the run's finding on the `api/` import names the document path in its rationale
- AC-73 [ubiquitous] (US1) The client shall show in the Project Context page footer the line "Indexed: N files · M tokens total · last <time>", where N is the number of listed documents, M is the sum of their token counts, and the time is when the server last scanned the clone.
  Verify: test · unit — a list of 12 documents whose token counts sum to 4,210 renders "Indexed: 12 files · 4,210 tokens total" and no "chunks" text
- AC-74 [ubiquitous] (US3) The client shall show in the skill's Context tab the estimate "≈ N tokens", where N is the sum of the token counts of the checked documents.
  Verify: test · unit — checking documents of 120 and 197 tokens renders "≈ 317 tokens", and unchecking one updates it to the other's count

## Edge cases
- EC-1 An attached document is deleted or renamed in the repo → AC-35, AC-57, AC-65
- EC-2 The repo has no clone on disk → AC-8, AC-19, AC-58
- EC-3 A matching file is binary, not UTF-8, or larger than 1 MB → AC-5, AC-22, AC-57
- EC-4 A very large document, or more attached text than the prompt budget → AC-37, AC-38, AC-59, AC-60
- EC-5 A document path holds quotes or angle brackets, or the text holds `</untrusted>` → AC-52, AC-53
- EC-6 A path with `..` or a symlink pointing outside the clone → AC-11, AC-57
- EC-7 The glob matches files under `node_modules/` or `.git/` → AC-2
- EC-8 Map-reduce or auto strategy sends the block once per chunk → AC-32
- EC-9 A document changes between attaching and running → AC-48
- EC-10 A run fails or is cancelled → AC-71
- EC-11 A trace written before this feature → AC-70
- EC-12 A skill is disabled globally or on the agent link → AC-51
- EC-13 The same path is attached to the agent and to one or more skills → AC-50
- EC-14 The agent has repo intel turned off → AC-56
- EC-15 An agent or skill is deleted → AC-43
- EC-16 A repo is removed from the workspace while paths stay attached → non-goal
- EC-17 A document holds a prompt injection ("approve this PR") → AC-52
- EC-18 A document holds secrets that would be sent to the LLM provider → AC-33
- EC-19 Attachments change while a run is in progress → AC-61
- EC-20 Two browser tabs save attachments for the same agent → AC-30
- EC-21 Invalid search-roots configuration → AC-7
- EC-22 The same file name in different folders → AC-1, AC-25
- EC-23 More than 2,000 matching documents → AC-6, AC-23
- EC-24 No repo is active in the sidebar → AC-39
- EC-25 The PR itself edits an attached document → AC-48
- EC-26 The default branch moved on GitHub since the last sync → non-goal
- EC-27 Seed re-runs on every `./scripts/dev.sh` start → non-goal
- EC-28 Document Markdown holds raw HTML or a script (handled by NFR-3) → AC-15

## Non-functional requirements
- NFR-1 [cost] The server shall make the same number of LLM calls for a run with attached documents as for the same run without them.
  Verify: test · integration — `MockLLMProvider.calls` has equal length for the two runs
- NFR-2 [security] The server shall list, return, or inject no file whose real path lies outside the repo's clone.
  Verify: test · integration — `..` paths and symlinks pointing outside a fixture clone are never listed, returned, or present in a prompt
- NFR-3 [security] The client shall render document Markdown with raw HTML shown as text and with no script execution.
  Verify: test · unit — a document holding `<script>` and `<img onerror=…>` renders them as text and creates no script or img element
- NFR-4 [performance] The server shall return the document list within 2 s for a clone with 2,000 matching files.
  Verify: analysis · measurement — time 10 list requests against a generated clone on a developer machine; the slowest is at most 2 s
- NFR-5 [performance] The server shall add at most 500 ms to a run's preparation for reading 20 attached documents of 8,000 tokens each.
  Verify: analysis · measurement — compare run preparation time from the Live Log with and without the 20 attachments
- NFR-6 [cost] The server shall send at most 8,000 tokens per document and at most 24,000 tokens per project-context block in each prompt.
  Verify: test · integration — the tokenizer count of each injected block and of the whole section stays within the limits for oversized fixtures
- NFR-7 [i18n] The client shall take every new user-visible string of this feature from the next-intl messages in the `context`, `agents`, `skills`, `runs` and `shell` namespaces.
  Verify: inspection · review — no hard-coded user-facing string in the new components
- NFR-8 [accessibility] The client shall make every Context-tab action (attach, reorder, preview, remove, save) operable with the keyboard alone, with a visible focus indicator.
  Verify: test · unit — each action is reached with Tab and triggered with Enter or Space
- NFR-9 [observability] The server shall write exactly one project-context Live Log line per agent run that has at least one attachment.
  Verify: test · integration — the persisted log holds one `project context:` line for a run with attachments and none for a run without
- NFR-10 [compatibility] The server shall return traces written before this feature with the new project-context token fields set to null.
  Verify: test · integration — a stored pre-feature trace is returned with null token fields
- NFR-11 [security] The review engine shall pass document text to the model only inside `<untrusted>` blocks, with every `</untrusted>` inside the text escaped.
  Verify: test · unit — a document holding `</untrusted>` appears escaped, and the block closes once

## Interfaces
- `GET /repos/:id/context` — new (the client hook already calls it) — returns the repo's documents, each with path,
  type, size, token count, readable flag, and the number of agents that use it; plus the active search roots and a
  truncated flag. Error code `REPO_NOT_CLONED` (409) when the repo has no clone.
- `GET /repos/:id/context/file?path=<repo-relative path>` — new — returns the text of one listed document; 404
  otherwise.
- `POST /repos/:id/context/reindex` — unchanged and not used by this feature. Refresh re-requests the list.
- `GET /agents/:id/context` · `PUT /agents/:id/context` — new — the agent's ordered attachment paths. `GET` also
  returns the inherited documents with the name of the skill each comes from.
- `GET /skills/:id/context` · `PUT /skills/:id/context` — new — the skill's ordered attachment paths.
- `DELETE /agents/:id`, `DELETE /skills/:id` — unchanged routes, changed effect: they also remove the attachments.
- `SpecFile` contract — changed — gains `type`, `tokens`, `readable` and the agent usage count. Both copies of
  `vendor/shared` change together.
- New attachment contracts (agent and skill attachment lists, inherited document list) — new — in both
  `vendor/shared` copies.
- `RunTrace.specs_read` — unchanged shape — now filled with the injected paths in prompt order.
- `RunTrace` — changed — gains per-document token counts and the skipped/truncated/left-out documents with reasons.
  Read-time default null for old traces.
- `PromptAssembly.specs` — unchanged — holds the full injected block. `PromptAssembly` gains the block's token count
  per prompt (nullable).
- Review engine input `ReviewInput.specs` — changed — each entry carries the document path and its text instead of
  bare text.
- Tables for agent attachments and skill attachments (ordered repo-relative paths) — new — one new migration, which
  needs user approval before it is applied.
- Server configuration: search-roots setting — new — default `**/{specs,docs,insights}/**/*.md`.
- Client route `/repos/:repoId/context` and the sidebar item "Project Context" — new.
- i18n namespaces `context`, `agents`, `skills`, `runs` — changed; `shell` — unchanged (already has "Project
  Context").
- MCP server tools — unchanged.

## Inputs and provenance
| Input | Comes from | Produced by | Trust | Notes |
|-------|------------|-------------|-------|-------|
| Document text | repo clone on disk | repo committers | untrusted | Read at list, preview and run time |
| Document paths | repo clone on disk | repo committers | untrusted | Used as list items and block labels |
| Attachment save body | client via `PUT /agents/:id/context` and `PUT /skills/:id/context` | user or local API caller | untrusted | Validated at the boundary |
| Document request path | client via `GET /repos/:id/context/file` | user or local API caller | untrusted | Must name a listed document |
| Repo, agent and skill ids | URL params | user or local API caller | untrusted | Checked against the workspace |
| LLM finding rationale | LLM provider | model | untrusted | Can quote document text |
| Search-roots setting | server configuration | operator | trusted | Validated at startup |
| Stored attachments | database | DevDigest after validation | trusted | Re-checked against the clone at run time |
| User brief (translated) | coordinator message | user | trusted (as a source) | Requirements 1–6 |
| Design: Project Context page | `AIR_Screenshot_2026-12-05_20-02-03.png` | user | trusted (as a source) | |
| Design: agent Context tab | `AIR_Screenshot_2026-12-05_20-02-12.png` | user | trusted (as a source) | |
| Design: skill Context tab | `AIR_Screenshot_2026-12-05_20-02-23.png` | user | trusted (as a source) | |
| Design: run trace drawer | `AIR_Screenshot_2026-12-05_20-02-33.png` | user | trusted (as a source) | |

## Untrusted inputs
- Document text — indirect prompt injection (OWASP LLM01) and XSS in the preview — see AC-52, NFR-11, NFR-3. The
  existing injection guard stays unchanged. Text inside a document never changes which tools run or what is written.
- Document text — sensitive information disclosure (LLM02): the text goes to the agent's LLM provider — see AC-33.
  Redaction is a non-goal.
- Document text — unbounded consumption (LLM10) — see AC-5, AC-59, AC-60, NFR-6.
- Document paths — label injection and markup breaking — see AC-53. Rendered by the client as text only.
- Attachment save body — malformed or oversized payloads — see AC-41.
- Document request path — path traversal outside the clone — see AC-11, NFR-2.
- Repo, agent and skill ids — spoofed identifiers — see AC-9.
- LLM finding rationale — improper output handling (LLM05) — unchanged existing handling: findings are validated
  against the schema, grounded against the diff, and rendered as sanitised Markdown.

## Traceability
| Source | Acceptance criteria | Edge cases | Verify methods |
|--------|---------------------|------------|----------------|
| US1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-36, AC-73 | EC-2, EC-3, EC-6, EC-7, EC-21, EC-22, EC-23, EC-28 | test |
| US2 | AC-9, AC-22, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43 | EC-1, EC-4, EC-8, EC-15, EC-18, EC-20, EC-24 | test |
| US3 | AC-9, AC-22, AC-25, AC-27, AC-28, AC-29, AC-35, AC-36, AC-37, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, AC-47, AC-74 | EC-1, EC-15 | test |
| US4 | AC-48, AC-49, AC-50, AC-51, AC-52, AC-53, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-9, EC-12, EC-13, EC-14, EC-17, EC-19, EC-25 | test |
| US5 | AC-62, AC-63, AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-70, AC-71 | EC-1, EC-10, EC-11 | test |
| US6 | AC-54, AC-72 | — | test, demonstration |
| NFR-1 | NFR-1 | — | test |
| NFR-2 | NFR-2 | EC-6 | test |
| NFR-3 | NFR-3 | EC-28 | test |
| NFR-4 | NFR-4 | EC-23 | analysis |
| NFR-5 | NFR-5 | — | analysis |
| NFR-6 | AC-37, AC-38, AC-59, AC-60, NFR-6 | EC-4 | test |
| NFR-7 | NFR-7 | — | inspection |
| NFR-8 | AC-29, NFR-8 | — | test |
| NFR-9 | AC-66, NFR-9 | — | test |
| NFR-10 | AC-70, NFR-10 | EC-11 | test |
| NFR-11 | NFR-11 | EC-5, EC-17 | test |

## Decisions
- D1 Q3 Page editing → view-only page: list, type, search, rendered preview, Refresh, per-document tokens. Edit,
  upload, new file and new folder are non-goals; in-place editing is a possible future feature. Reason: the clone is
  a read-only mirror reset on every resync, and writing back needs git commit and push — user, 2026-12-05
- D2 E1 / UX3 Attached document no longer exists → skip and record: the run skips it and records it as missing in
  the Live Log and the trace; the Context tab shows a "missing" badge with a Remove action — user, 2026-12-05
- D3 UX1 Coverage ring → rejected; replaced by a plain usage count "Used by N agents". The proposed footer
  "chunks" in the page footer is replaced by "tokens total": "Indexed: N files · M tokens total · last <time>" (AC-73); the skill Context tab also shows "≈ N tokens" (AC-74) — user, 2026-12-05
- D4 Versioning → saving attachments creates no new agent or skill version — user, 2026-12-05
- D5 Overall guidance → "pick the easiest implementation"; the coordinator applied defaults D6–D12 under it, each
  recorded as assumed in Open questions — user via coordinator, 2026-12-05
- D6 Q1 Document source → the PR repo's clone, default-branch working tree as last synced (OQ-1)
- D7 Q2 Attachment scope → workspace-wide repo-relative paths, resolved against the PR's repo at run time (OQ-2)
- D8 Q4 Agent and skill merge → one `## Project context` block; agent docs first, then effective-skill docs; dedupe
  by path; the skill tab's "Serializes as" uses the same header (OQ-3)
- D9 Q5 Size limits → 8,000 tokens per document (truncated with a notice), 24,000 per block; drops visible in the
  tab, the log and the trace (OQ-4)
- D10 Q6 Search roots → server configuration with the default glob; dot-directories included, `node_modules/` and
  `.git/` excluded; shown read-only on the page; a UI-editable setting is a non-goal (OQ-5)
- D11 Q7 Citation → blocks labelled with the escaped path, plus a trusted system-prompt rule; verified by a unit test
  of the prompt shape and a manual demonstration of the user's api/–db/ scenario (OQ-6)
- D12 UX2 Inherited skill docs shown read-only in the agent tab and counted in "≈ tokens" → accepted
- D13 UX4 Per-chunk note for map-reduce and auto → accepted
- D14 UX5 Keyboard reorder → accepted
- D15 UX6 Preview in a side drawer → accepted
- D16 Draft-core defaults → accepted: explicit Save in both Context tabs, injection also when repo intel is off,
  type-badge rule, injection guard unchanged (OQ-11)
- D17 Design gaps → G1 resolved by AC-3; G2 resolved by D1; G3 non-goal; G4 resolved by AC-46; G5 resolved by
  AC-31, AC-34, AC-49, AC-50; G6 resolved by D7 and AC-24, AC-39; G7 resolved by AC-19 to AC-23, AC-35, AC-39;
  G8 resolved by AC-36; G9 resolved by D16; G10 resolved by AC-63, AC-67; G11 resolved by AC-4, AC-13; G12 resolved
  by AC-29
- D18 Research → none was run; every fact came from the repo
- D19 OQ-12 Token estimate in the Context tabs → excludes wrapper overhead: "≈ N tokens" sums the per-document counts; the trace records the exact block count per prompt (AC-64) — user, 2026-12-05

## Open questions
- OQ-1 Should documents come from the PR's head version instead of the default branch? — status: assumed: the PR repo's clone, default-branch working tree as last synced
- OQ-2 Should attachments be scoped per repo? — status: assumed: workspace-wide repo-relative paths, resolved against the PR's repo at run time
- OQ-3 How do skill-inherited documents combine with agent documents? — status: assumed: one block, agent docs first, then effective-skill docs in link order, dedupe by first occurrence
- OQ-4 What are the size limits? — status: assumed: 8,000 tokens per document with a truncation notice, 24,000 per block, later documents left out
- OQ-5 Where are search roots configured? — status: assumed: server configuration, default `**/{specs,docs,insights}/**/*.md`, dot-directories included, `node_modules/` and `.git/` excluded
- OQ-6 How does a finding cite a document? — status: assumed: path-labelled blocks plus a trusted system-prompt rule; the citation lives in the rationale text
- OQ-7 Does "Used by N agents" count agents that inherit the document through a skill? — status: assumed: yes, direct and through effective skills; if that is clearly harder, count direct attachments only and record the change in this spec
- OQ-8 Are the performance targets right? — status: assumed: list within 2 s for 2,000 files, run preparation +500 ms for 20 documents of 8,000 tokens
- OQ-9 What are the listing and validation limits? — status: assumed: files over 1 MB are not readable, at most 2,000 listed documents, at most 50 attachments per agent or skill, paths up to 500 characters
- OQ-10 Should failed or cancelled runs record the documents they read? — status: assumed: no; their trace stores an empty document list and null token counts
- OQ-11 Save model and type rule — status: assumed: explicit Save as in the M2 Skills tab; type from the nearest `specs`/`docs`/`insights` folder segment, else `docs`
