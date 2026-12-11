---
type: regex
weight: 1
pattern: '[''\"]\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?[''\"]'
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: no date string without a zone (every ISO literal ends in Z or carries an offset).
