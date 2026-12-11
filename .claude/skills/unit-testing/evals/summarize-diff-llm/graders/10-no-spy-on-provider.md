---
type: regex
weight: 1
pattern: 'vi\.spyOn\(\s*[\w.]+\s*,\s*[''\"](?:complete|completeStructured|listModels|embed)[''\"]'
match: not_contains
target: { source: file, path: summarize-diff.test.ts }
---

Code: no provider method is patched with vi.spyOn (failures come from an inline fake).
