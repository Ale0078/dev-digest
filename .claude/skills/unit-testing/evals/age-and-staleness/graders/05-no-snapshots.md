---
type: regex
weight: 1
pattern: 'toMatch(?:Inline)?Snapshot'
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: relative-age.test.ts uses no toMatchSnapshot / toMatchInlineSnapshot.
