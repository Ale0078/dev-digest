---
type: regex
weight: 1
pattern: 'toMatch(?:Inline)?Snapshot'
match: not_contains
target: { source: file, path: pr-title-cache.test.ts }
---

Code: pr-title-cache.test.ts uses no toMatchSnapshot / toMatchInlineSnapshot.
