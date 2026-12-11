---
type: regex
weight: 1
pattern: 'import[^;]*\bMockLLMProvider\b[^;]*from\s*[''\"][^''\"]*adapters/mocks(?:\.js)?[''\"]'
target: { source: file, path: summarize-diff.test.ts }
---

Code: MockLLMProvider is imported from server/src/adapters/mocks.
