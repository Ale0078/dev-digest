---
type: regex
weight: 1
pattern: 'afterEach\((?:(?!\n\s*\}\);)[\s\S])*vi\.useRealTimers\('
target: { source: file, path: review-stale.test.ts }
---

Code: vi.useRealTimers() is called inside afterEach.
