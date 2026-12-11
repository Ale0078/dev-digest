---
type: regex
weight: 1
pattern: 'vi\.mock\(\s*[''\"]\./relative-age'
match: not_contains
target: { source: file, path: relative-age.test.ts }
---

Code: relative-age.test.ts does not vi.mock the module under test (./relative-age).
