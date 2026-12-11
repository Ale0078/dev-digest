---
type: regex
weight: 1
pattern: 'vi\.spyOn\([^,]+,\s*[''\"](?:normalizeTitle|getPrTitle)[''\"]'
match: not_contains
target: { source: file, path: pr-title-cache.test.ts }
---

Code: normalizeTitle and getPrTitle are not spied on.
