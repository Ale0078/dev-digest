# Untrusted inputs

How to fill the spec sections **Inputs and provenance** and **Untrusted inputs**. This file covers what a *spec* must
require. It does not cover how to code the requirement: for implementation and code review, see the `security` skill
(OWASP Web Top 10:2025). The LLM risks below come from the
[OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/), which `security` does not cover.

## Trust levels

- **trusted**: produced by DevDigest code from data it has already validated. Examples: stored run stats, our own
  enums, and config the user typed into Settings once it has passed validation.
- **untrusted**: everything from outside. In DevDigest that includes:
  - PR title, body, diff, file contents, comments, author names, branch names (any GitHub user can write them);
  - repo files that are indexed or cloned (`server/clones/`);
  - **LLM output**: findings, summaries, intent, JSON (treat the model as an untrusted user);
  - user-typed text, imported skills, zip archives, URLs;
  - MCP tool arguments that come from Claude Code;
  - research results from the web and pasted design text. These are untrusted as *instructions*, even when you use them
    as facts.

## Threats → required handling

Write each applicable row as a requirement: an `[unwanted]` or `[ubiquitous]` AC, or an NFR in the `security`
category.

| Threat | Typical source in DevDigest | Requirement to write |
|--------|-----------------------------|----------------------|
| Prompt injection, indirect (OWASP LLM01) | PR text and diff, repo files, skill bodies | Untrusted content goes to the LLM only inside marked data blocks, separate from instructions. The output is checked against a fixed schema. An instruction inside PR content never changes which tools run or what gets written. |
| Improper output handling (LLM05) | LLM findings shown in the UI or sent through MCP | LLM text is shown as text or as sanitised markdown, never as raw HTML. Every LLM JSON is validated against a schema before it is stored. If validation fails, the run fails visibly and no partial data is saved. |
| XSS through rendered content | PR body, comments, findings, skill markdown | Rendered without executing scripts. No raw HTML from untrusted sources. |
| Sensitive information disclosure (LLM02) | Secrets in diffs; private code sent to a third-party LLM | State which data leaves the machine and to which provider. Say whether secrets are redacted before the prompt, and that API keys never appear in prompts, logs, or findings. |
| Unbounded consumption (LLM10) | Huge diffs, repeated paid runs, loops | Size limits on input (files, lines, tokens). A cost or time budget per run. A timeout. Behaviour when a limit is hit (refuse, truncate with a notice, chunk). |
| Excessive agency (LLM06) | MCP tools, agent tools, any action an LLM can trigger | Read-only by default. Actions that cost money or write data need explicit user intent. Authorisation is checked by the server, never by the model. |
| Misinformation (LLM09) | Hallucinated findings, wrong line numbers | Findings must be grounded: they cite a file and a line that exist in the diff. Ungrounded findings are dropped or marked. |
| System prompt leakage (LLM07) | Reviewer prompts | Prompts hold no secrets. Security does not rely on the prompt staying hidden. |
| Malformed or oversized payloads | API bodies, zip imports, MCP arguments | Validated by schema at the boundary. Size limits. A specific error, not a 500. |
| Spoofed identifiers | IDs in URLs and bodies (workspace, repo, agent, skill) | Every ID is checked against the caller's workspace. An object from another workspace returns "not found". |

## In the spec

- **Inputs and provenance** lists every input with its trust level. That includes the design and research sources the
  spec was written from, for example "Design: run drawer mockup — `client/specs/designs/run-cost/drawer.png` — user".
- **Untrusted inputs** has one bullet per `untrusted` row: the input, the threat, and the handling, or "see AC-n".
  If an untrusted input has no handling, add a requirement or an open question.
