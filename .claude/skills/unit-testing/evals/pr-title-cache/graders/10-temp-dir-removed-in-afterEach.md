---
type: regex
weight: 1
pattern: 'afterEach\((?:(?!\n\s*\}\);)[\s\S])*\brm(?:Sync)?\([^)]*recursive:\s*true'
target: { source: file, path: pr-title-cache.test.ts }
---

Code: the temp dir is removed with rm(..., { recursive: true }) inside afterEach.
