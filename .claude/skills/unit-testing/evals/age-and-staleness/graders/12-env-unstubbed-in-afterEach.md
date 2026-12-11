---
type: regex
weight: 1
pattern: 'afterEach\((?:(?!\n\s*\}\);)[\s\S])*vi\.unstubAllEnvs\('
target: { source: file, path: relative-age.test.ts }
---

Code: vi.unstubAllEnvs() is called inside afterEach.
