---
type: regex
weight: 1
pattern: 'toMatch(?:Inline)?Snapshot'
match: not_contains
target: { source: file, path: summarize-diff.test.ts }
---

Code: summarize-diff.test.ts uses no toMatchSnapshot / toMatchInlineSnapshot.
