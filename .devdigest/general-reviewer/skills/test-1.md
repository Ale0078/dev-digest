### test-1
4 house conventions extracted from Ale0078/dev-digest

# test-1

House conventions detected in `Ale0078/dev-digest`. Flag changes that violate any rule below and cite the offending `file:line`.

## 1. TypeScript path aliases are configured in `tsconfig.json` using `@/*` for local source and `@devdigest/*` for vendored packages.
Detected in `client/tsconfig.json:22-28`:
```
"paths": {
      "@/*": ["./src/*"],
      "@devdigest/shared": ["./src/vendor/shared/index.ts"],
      "@devdigest/shared/*": ["./src/vendor/shared/*"],
      "@devdigest/ui": ["./src/vendor/ui/index.ts"],
      "@devdigest/ui/*": ["./src/vendor/ui/*"]
    },
```

## 2. React Query mutations invalidate related queries on success
Detected in `client/src/lib/hooks/agents.ts:61-70`:
```
export function useUpdateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateAgentInput) => api.put<Agent>(`/agents/${id}`, patch),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.setQueryData(["agent", data.id], data);
    },
  });
}
```

## 3. React Query hooks are defined in domain-specific files under `client/src/lib/hooks/` and exported via a barrel `index.ts`.
Detected in `client/src/lib/hooks/index.ts:1-8`:
```
/* hooks/ barrel — every React Query hook over the F1/feature APIs.
   Import from "@/lib/hooks" for the platform hooks (settings/repos/pulls/context)
   or from a domain file directly (e.g. "@/lib/hooks/reviews") — both resolve here. */
export * from "./core";
export * from "./agents";
export * from "./reviews";
export * from "./trace";
export * from "./repo-intel";
```

## 4. API fetch headers
Detected in `client/src/lib/api.ts:26-32`:
```
headers: {
        // Only declare a JSON body when one is actually sent — otherwise a
        // body-less POST/PUT (e.g. tour generate, refresh, reindex) trips
        // Fastify's "Body cannot be empty when content-type is application/json".
        ...(init?.body != null ? { "content-type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
```