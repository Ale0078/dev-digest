---
type: regex
weight: 1
pattern: 'expect\([^\n]*\.calls\b'
target: { source: file, path: summarize-diff.test.ts }
---

Code: at least one expect(...) checks what was sent through llm.calls.
