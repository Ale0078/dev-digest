# M4 devdigest_mcp: a local MCP server for Claude Code

`mcp/` is a separate npm package that runs as a **stdio MCP server**. Claude Code starts it as a child process
(`node mcp/dist/index.js`, registered by the repo-root `.mcp.json`) and it calls the running DevDigest Fastify API over
HTTP. It adds no routes and changes nothing in `server/`. Setup, env table and troubleshooting live in
[`mcp/README.md`](../../mcp/README.md); module rules in [`mcp/CLAUDE.md`](../../mcp/CLAUDE.md). The decisions behind
the design are in [ADR 0001](../adr/0001-devdigest-mcp-architecture.md). Plan: `specs/plans/m4-devdigest-mcp.md`.

## Tools

Five tools are registered in a fixed order (`mcp/src/server.ts:51-55`). Server name `devdigest_mcp`, version `0.1.0`
(`mcp/src/server.ts:14-15`).

| Tool | Behaviour | API routes used | Writes |
|---|---|---|---|
| `list_agents` | agents without their prompt | `GET /agents` | no |
| `run_agent_on_pr` | start a run, wait, return verdict + findings | `GET /repos`, `GET /agents`, `GET /repos/:id/pulls`, `GET /pulls/:id`, `POST /pulls/:id/review`, `GET /pulls/:id/runs`, `GET /pulls/:id/reviews` | yes (paid LLM run) |
| `get_findings` | latest completed review per agent, plus agents running now | `GET /pulls/:id/reviews`, `GET /pulls/:id/runs/active` (plus resolution routes) | no |
| `get_conventions` | extracted repo rules | `GET /repos/:id/conventions` | no |
| `get_blast_radius` | stub; always an `isError` result (message E13) | none | no |

Routes: `mcp/src/adapters/http-api.ts:28-55`. Annotations: read tools are read-only and idempotent, the write tool is
`readOnlyHint:false, idempotentHint:false, openWorldHint:true` (`mcp/src/tools/shared.ts:19-31`). Only
`run_agent_on_pr` and `get_findings` declare an `outputSchema` (`mcp/test/surface.test.ts:60-64`).

Arguments: `repo` is `owner/name` (regex `^[\w.-]+\/[\w.-]+$`), `pr` a positive integer, `agent` a name or id
(`mcp/src/tools/shared.ts:5-16`). The PR must already be imported; the tools never import PRs or add repos.

Failures are tool results (`isError: true`, forward-leading text), not protocol errors
(`mcp/src/tools/shared.ts:33-37`). Every message is in `mcp/src/domain/messages.ts`.

## Layers

Dependencies point inward: tools, then application, then ports, then domain. The HTTP adapter implements the port and
is wired in only by the composition root (`mcp/src/server.ts:41-43`). Responsibilities per layer:

- **tools** (`mcp/src/tools/`): MCP adapter. Validates arguments with local zod 4 schemas, calls one use case, maps
  the result to `structuredContent` plus a text mirror, or to an `isError` result. Turns the use-case progress
  callback into `notifications/progress` only when the client sent a `progressToken`
  (`mcp/src/tools/run-agent-on-pr.ts:33-52`).
- **application** (`mcp/src/application/`): one use case per tool. Owns polling, the deadline, abort handling and the
  progress callback. Time and sleeping are injected (`mcp/src/application/deps.ts:9-16`). No MCP SDK, no HTTP.
- **ports** (`mcp/src/ports.ts`): `DevDigestPort`, the API as the use cases see it.
- **domain** (`mcp/src/domain/`): pure logic: repo/agent/PR resolution, "latest review per agent", output shaping and
  the result size cap, and the pinned failure messages.
- **adapters** (`mcp/src/adapters/http-api.ts`, `schemas.ts`): `HttpDevDigestApi` implements the port with `fetch`;
  every JSON body is `safeParse`d by a local zod 4 schema, and a mismatch becomes an actionable error.

Enforced by `mcp/test/surface.test.ts:81-90` (no `adapters/` import from tools, application, domain or ports; no MCP
SDK in application or domain) and `:92-94` (no `@devdigest/shared`, no relative import of another package).

```mermaid
flowchart LR
  cc["Claude Code"]
  subgraph mcp["mcp/ (node dist/index.js)"]
    direction TB
    idx["index.ts / server.ts<br/>composition root"]
    tools["tools/<br/>MCP adapter"]
    app["application/<br/>use cases"]
    ports["ports.ts<br/>DevDigestPort"]
    dom["domain/<br/>pure logic"]
    http["adapters/http-api.ts<br/>fetch + zod 4 schemas"]
    idx --> tools
    tools --> app
    app --> ports
    ports --> dom
    http -. implements .-> ports
    idx -. wires .-> http
  end
  api["server/ Fastify API :3001<br/>unchanged"]
  cc <-->|"stdio JSON-RPC"| tools
  http -->|"HTTP JSON"| api
```

Code: `mcp/src/index.ts`, `mcp/src/server.ts`, `mcp/src/ports.ts`, `mcp/src/adapters/http-api.ts`.

## Configuration and process behaviour

`loadConfig` is the only env reader besides `index.ts` (`mcp/src/config.ts:21-31`). Variables and defaults:
`DEVDIGEST_API_URL` (`http://127.0.0.1:3001`), `DEVDIGEST_MCP_RUN_TIMEOUT_MS` (600000, min 10000),
`DEVDIGEST_MCP_POLL_MS` (3000, min 500), `DEVDIGEST_MCP_HTTP_TIMEOUT_MS` (30000, min 1000)
(`mcp/src/config.ts:3-8`). The base URL never comes from tool arguments. stdout carries JSON-RPC only; the process
exits on stdin close, SIGINT and SIGTERM (`mcp/src/index.ts:21-24`). Each HTTP call has its own timeout combined with
the MCP request's abort signal (`mcp/src/adapters/http-api.ts:64-66`).

## `run_agent_on_pr`

The call blocks until the run ends. Steps (`mcp/src/application/run-agent-on-pr.ts:41-115`):

1. Resolve repo, then agent, then PR (the PR list route may sync from GitHub, so it goes last).
2. `GET /pulls/:id`, as the UI does before Run (refreshes the PR's files server-side).
3. `POST /pulls/:id/review` with `{agentId}`. HTTP 429 maps to message E7; other start failures to E4.
4. Poll `GET /pulls/:id/runs` every `pollMs` until the row with this `run_id` is `done`. `failed` returns E8,
   `cancelled` returns E8c. A 429 while polling sleeps `retry-after` (5 s default) and retries until the deadline.
5. On `done`, read `GET /pulls/:id/reviews` and pick the row with this `run_id` and `kind === 'review'`. If absent,
   retry once after one poll interval, then return E9.
6. Shape the review (concise format, all severities) and cap the result size before returning.

Reading by `run_id` is safe because the server inserts the review and findings before it marks the run `done`
(`server/src/modules/reviews/run-executor.ts:302-313`, then `:327-328`). The start route is rate limited to 10 per
minute (`server/src/modules/reviews/routes.ts:29`).

Timeout and abort stop only the wait. The server run is **not** cancelled; the tool result is an `isError` message
(E10 on timeout, E11 on abort) that tells the model to call `get_findings` later
(`mcp/src/domain/messages.ts:43-47`).

```mermaid
sequenceDiagram
  participant CC as Claude Code
  participant T as tools/run-agent-on-pr
  participant A as application/runAgentOnPr
  participant H as adapters/http-api
  participant API as Fastify API

  CC->>T: tools/call run_agent_on_pr(repo, pr, agent)
  T->>A: runAgentOnPr(signal, onProgress)
  A->>H: listRepos, listAgents, listPulls (resolve)
  H->>API: GET /repos, GET /agents, GET /repos/:id/pulls
  A->>H: getPull
  H->>API: GET /pulls/:id
  A->>H: startRun(agentId)
  H->>API: POST /pulls/:id/review
  API-->>H: runs[0].run_id
  loop every pollMs until done, deadline or abort
    A->>H: listRuns
    H->>API: GET /pulls/:id/runs
    API-->>A: status of run_id
    A-->>T: onProgress(elapsedSec)
    T-->>CC: notifications/progress (only with progressToken)
  end
  alt status done
    A->>H: listReviews
    H->>API: GET /pulls/:id/reviews
    API-->>A: review with run_id
    A-->>T: verdict, score, findings (capped)
    T-->>CC: structuredContent + text
  else failed or cancelled
    A-->>T: E8 or E8c
    T-->>CC: isError result
  else timeout (E10) or abort (E11)
    A-->>T: stop waiting, run keeps running
    T-->>CC: isError, "call get_findings later"
    CC->>T: tools/call get_findings(repo, pr, agent)
    T->>A: getFindings
    A->>H: listReviews, listActiveRuns
    H->>API: GET /pulls/:id/reviews, GET /pulls/:id/runs/active
    A-->>CC: latest review, or E12 plus agents running now
  end
```

Code: `mcp/src/application/run-agent-on-pr.ts`, `mcp/src/tools/run-agent-on-pr.ts`,
`mcp/src/application/get-findings.ts`.

## `get_findings`

Resolves repo and PR, optionally the agent, then reads reviews and active runs in parallel
(`mcp/src/application/get-findings.ts:37-57`). Only `kind === 'review'` rows count and only each agent's newest one
is kept, a local copy of the server rule (`mcp/src/domain/findings.ts` (`latestReviewPerAgent`)). With no completed review it returns
E12, which lists agents running now. Arguments `min_severity` (default `SUGGESTION`), `limit` (1-50, default 20) and
`response_format` (`concise` | `detailed`, default `concise`) are defined in `mcp/src/tools/get-findings.ts:14-27`.

## Output size

Each result (structured JSON plus text mirror) is held under 24 000 characters (`RESULT_CAP_CHARS`,
`mcp/src/domain/findings.ts` (`RESULT_CAP_CHARS`)). When over, the lowest-severity findings are dropped first and a hint says how to
narrow the query (`mcp/src/domain/findings.ts` (`capResult`), `truncationHint` in `mcp/src/domain/messages.ts:55`).

## Tests

Hermetic (fake port and fetch, in-memory SDK client, spawned stdio process): `mcp/test/`. A bridge test against a real
API is `server/test/mcp-bridge.it.test.ts` (needs Docker and a built `mcp/dist`).

## Not covered here

- `get_blast_radius` is a stub (`mcp/src/domain/messages.ts:52-53`).
- Cancelling a server run from MCP is not implemented.
