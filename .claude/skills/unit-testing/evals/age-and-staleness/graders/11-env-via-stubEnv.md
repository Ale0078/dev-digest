---
type: regex
weight: 1
pattern: 'vi\.stubEnv\(\s*[''\"]DEVDIGEST_STALE_DAYS'
target: { source: file, path: relative-age.test.ts }
---

Code: DEVDIGEST_STALE_DAYS is set through vi.stubEnv.
