---
type: regex
weight: 1
pattern: '\.id\)\s*\.(?:toBe|toEqual|toStrictEqual)\(\s*[''\"]'
match: not_contains
target: { source: file, path: summarize-diff.test.ts }
---

Code: the random id is never compared to an exact string literal.
