---
type: regex
weight: 1
pattern: '\n(?![ \t]*(?://|/?\*))[^\n]*[^\s/][ \t]*\n[ \t]*(?:await\s+)?expect(?:\.soft)?\('
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: in relative-age.test.ts, the line above every expect(...) is a comment.
