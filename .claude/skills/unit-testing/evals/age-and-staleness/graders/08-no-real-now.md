---
type: regex
weight: 1
pattern: '^(?![ \t]*(?://|\*)).*(?:\bDate\.now\(\)|new Date\(\))'
flags: m
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: outside comments, the test never calls Date.now() or new Date() with no argument.
