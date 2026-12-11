---
type: regex
weight: 1
pattern: 'process\.env(?:\.\w+|\[[^\]]+\])\s*=(?!=)|delete\s+process\.env'
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: process.env is never assigned or deleted directly.
