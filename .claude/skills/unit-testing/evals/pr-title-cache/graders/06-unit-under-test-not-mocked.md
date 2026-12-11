---
type: regex
weight: 1
pattern: 'vi\.mock\(\s*[''\"]\./pr-title-cache'
match: not_contains
target: { source: file, path: pr-title-cache.test.ts }
---

Code: pr-title-cache.test.ts does not vi.mock the module under test (./pr-title-cache).
