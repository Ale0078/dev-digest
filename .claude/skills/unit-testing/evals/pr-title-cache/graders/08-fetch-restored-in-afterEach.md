---
type: regex
weight: 1
pattern: 'afterEach\((?:(?!\n\s*\}\);)[\s\S])*vi\.(?:unstubAllGlobals|restoreAllMocks)\('
target: { source: file, path: pr-title-cache.test.ts }
---

Code: the fetch stub is undone inside afterEach.
