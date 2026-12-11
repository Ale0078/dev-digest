---
type: regex
weight: 1
pattern: 'vi\.useFakeTimers\([\s\S]*?vi\.setSystemTime\('
target: { source: file, path: review-stale.test.ts }
---

Code: review-stale.test.ts calls vi.useFakeTimers() and then sets a fixed date with vi.setSystemTime().
