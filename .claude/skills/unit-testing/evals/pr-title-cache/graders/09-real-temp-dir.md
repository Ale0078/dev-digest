---
type: regex
weight: 1
pattern: '\bmkdtemp(?:Sync)?\('
target: { source: file, path: pr-title-cache.test.ts }
---

Code: the cache uses a real temp dir from mkdtemp.
