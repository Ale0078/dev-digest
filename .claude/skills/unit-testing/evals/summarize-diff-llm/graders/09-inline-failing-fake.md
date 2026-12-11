---
type: regex
weight: 1
pattern: 'implements\s+LLMProvider\b|:\s*LLMProvider\s*=\s*\{'
target: { source: file, path: summarize-diff.test.ts }
---

Code: the file defines an inline LLMProvider fake (class implements LLMProvider or an object typed LLMProvider).
