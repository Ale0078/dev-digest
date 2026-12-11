---
type: regex
weight: 1
pattern: 'vi\.mock\(\s*[''\"]\./review-stale|vi\.spyOn\([^,]+,\s*[''\"]isReviewStale[''\"]|vi\.fn\([^)]*isReviewStale'
match: not_contains
target: { source: file, path: review-stale.test.ts }
---

Code: review-stale.test.ts does not vi.mock ./review-stale and does not spy on or replace isReviewStale.
