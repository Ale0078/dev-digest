---
type: regex
weight: 1
pattern: 'beforeEach\((?:(?!\n\s*\}\);)[\s\S])*vi\.stubGlobal\(\s*[''\"]fetch[''\"]'
target: { source: file, path: pr-title-cache.test.ts }
---

Code: fetch is replaced with vi.stubGlobal inside beforeEach, so no test can reach the real network.
