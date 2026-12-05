# devdigest_mcp

A local **stdio MCP server** that lets Claude Code use DevDigest: list the reviewer agents, run one on an
imported PR and get a concise grounded verdict, read existing findings and repo conventions. It is a thin
bridge: it only calls the running DevDigest API over HTTP (`DEVDIGEST_API_URL`, default `http://127.0.0.1:3001`).

Built with `@modelcontextprotocol/server` 2.x (SDK v2) and `zod` 4, both local to this package.

## Tools

In Claude Code they appear as `mcp__devdigest_mcp__<tool>`.

| Tool | Does | Writes? |
|---|---|---|
| `list_agents` | name, id, model, enabled for each agent (never the prompt) | no |
| `run_agent_on_pr(repo, pr, agent)` | starts a run, waits for it (progress notifications), returns `{verdict, score, findings}` | **yes**: paid LLM run, new review |
| `get_findings(repo, pr, agent?, min_severity?, limit?, response_format?)` | latest completed review per agent, plus agents running now | no |
| `get_conventions(repo, include_pending?)` | extracted coding rules with evidence file and lines | no |
| `get_blast_radius(repo, pr)` | what the PR can break: changed symbols, their callers as `file:line`, and the endpoints/crons those callers reach (reads the precomputed repo index; no LLM; same map as the UI) | no |

`repo` is `owner/name` as added in DevDigest (case-insensitive); `pr` is the PR number. The PR must already
be imported; importing a PR, adding a repo and extracting conventions stay in the UI. Every failure is an
`isError` result whose text says what to do next (messages are pinned in `src/domain/messages.ts`).
Each result is capped at 24 000 characters.

## Setup

```sh
cd mcp && npm ci && npm run build      # the runtime entry is dist/index.js (rebuild after every edit)
./scripts/dev.sh                       # the API + Postgres must be running (needs your approval: it migrates)
```

The repo-root `.mcp.json` registers `devdigest_mcp` (`node mcp/dist/index.js`). Start `claude` in the repo
root, approve the project server, and check `/mcp`. To register it without `.mcp.json`:

```sh
claude mcp add --scope local devdigest_mcp -e DEVDIGEST_API_URL=http://127.0.0.1:3001 -- node "$(pwd)/mcp/dist/index.js"
```

## Configuration (environment)

| Variable | Default | Meaning |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | API base URL (never taken from tool arguments) |
| `DEVDIGEST_MCP_RUN_TIMEOUT_MS` | `600000` (min 10000) | how long `run_agent_on_pr` waits |
| `DEVDIGEST_MCP_POLL_MS` | `3000` (min 500) | run status poll interval |
| `DEVDIGEST_MCP_HTTP_TIMEOUT_MS` | `30000` | per HTTP request timeout |

## Architecture

Dependencies point inward (the `onion-architecture` rules applied by analogy; that skill formally covers `server/`):

```
index.ts / server.ts   composition root (the only place the adapter meets the port)
  tools/*              MCP adapter: arguments -> use case -> structuredContent / text / isError
  application/*        use cases (polling, deadline, abort, progress callback); no MCP, no HTTP
  ports.ts             DevDigestPort
  domain/*             pure: resolve, latest-review-per-agent, format + size cap, messages
adapters/http-api.ts   implements DevDigestPort with fetch + local zod 4 response schemas
```

A run: resolve repo, agent and PR, `GET /pulls/:id` (what the UI does before Run), `POST /pulls/:id/review`,
poll `GET /pulls/:id/runs` until `done`, then read `GET /pulls/:id/reviews` by `run_id`. Aborting the MCP call or
hitting the timeout stops the wait but does not cancel the server run.

## Commands

```sh
npm run typecheck && npm run build && npm test   # hermetic: fake port/fetch, in-memory SDK client, spawned stdio process
npm start                                        # node dist/index.js (JSON-RPC on stdin/stdout)
```

`server/test/mcp-bridge.it.test.ts` runs the built server against a real API (needs Docker and `npm run build`).

## Troubleshooting

- **Tools missing in `/mcp`**: `mcp/dist` is not built, or `claude` was not started from the repo root.
- **"DevDigest API is not reachable"**: start the API, or set `DEVDIGEST_API_URL`.
- **"forbidden_host"**: use `http://127.0.0.1:3001`, or add the hostname to `API_ALLOWED_HOSTS` in `server/.env`.
- **"PR #N is not imported"**: set a GitHub token in Settings and open the repo in the UI to sync.
