---
type: regex
weight: 1
pattern: 'vi\.mock\(\s*[''\"]\./summarize-diff'
match: not_contains
target: { source: file, path: summarize-diff.test.ts }
---

Code: summarize-diff.test.ts does not vi.mock the module under test (./summarize-diff).
