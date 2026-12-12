# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Skills, Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff · findings)<br/>?tab=diff&file=&line= deep link"]

  SKILLS["/skills<br/>list + import drawer"] --> SKILL["/skills/:id<br/>config · preview · stats · versions · context"]
  SKILLS --> SKILLNEW["/skills/new<br/>create"]
  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills · context · evals)<br/>?tab=evals&case=&lt;id|new&gt;"]
  EVAL["/eval<br/>Eval Dashboard"] --> AGENTEVAL["/eval/agents/:id<br/>metrics · trend · run history · compare<br/>?run=&lt;id&gt; run detail"]
  CONV["/repos/:repoId/conventions<br/>extract · accept/reject · create skill"]
  CTX["/repos/:repoId/context<br/>Project Context: browse · preview Markdown docs"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/smart-diff · /pulls/:id/brief · /pulls/:id/blast · /pulls/:id/prior-prs<br/>POST /pulls/:id/brief · /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  SKILLS -->|"GET/POST /skills · PUT/DELETE /skills/:id<br/>POST /skills/import/preview (multipart) · /skills/token-count"| API
  SKILL -->|"GET /skills/:id · /versions · /stats<br/>POST /skills/:id/versions/:v/restore<br/>GET/PUT /skills/:id/context"| API
  AGENTS -->|"/agents · /agents/:id · GET/POST /agents/:id/skills<br/>GET/PUT /agents/:id/context"| API
  AGENT -->|"GET/POST /agents/:id/eval-cases · GET/PUT/DELETE /eval-cases/:id · POST /eval-cases/:id/confirm<br/>GET/POST /agents/:id/eval-runs"| API
  PR -->|"POST /findings/:id/eval-case"| API
  EVAL -->|"GET /eval/dashboard"| API
  AGENTEVAL -->|"GET /agents/:id/eval-runs · /eval-runs/:id<br/>POST /agents/:id/eval-runs"| API
  CTX -->|"GET /repos/:id/context · GET /repos/:id/context/file?path="| API
  SETTINGS -->|"/settings · /providers"| API
  CONV -->|"GET /repos/:id/conventions · POST /extract · PATCH/DELETE /:cid<br/>POST /repos/:id/conventions/skills"| API
```

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
