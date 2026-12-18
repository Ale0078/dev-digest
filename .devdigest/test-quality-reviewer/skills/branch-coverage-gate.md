### branch-coverage-gate
Apply whenever the diff adds or changes conditional logic in production code (if/else, switch, ternary, early return, guard clause, throw, catch). Map every new branch to a test in the diff that drives execution into it and asserts its outcome, and report each branch that has none.

# Branch coverage gate

Every new or changed branch in production code must have at least one test in this
PR that (a) drives execution into that branch and (b) asserts its observable
outcome. A branch reached only incidentally, or reached without an assertion on its
result, does not count.

## What counts as a branch
- Each arm of `if` / `else if` / `else`, every `switch` case (including `default`),
  both sides of a ternary.
- Early returns and guard clauses (`if (!x) return …`, `if (n === 0) return 0`).
- Every `throw` and every distinct error or rejection path, including `catch`
  blocks that translate errors (for example into an HTTP status code).
- Fallbacks that change behaviour (`a ?? fallback`, `a || fallback`) when the
  fallback path is new.

## Procedure
1. List every branch the diff adds or changes, with its file:line.
2. For each one, find the test case that enters it and note the triggering input.
3. Check that the test asserts that branch's specific outcome: the returned value,
   the error type / code / message, the status code, or the side effect (or its
   absence).
4. Every branch without such a test is a finding. A happy-path test does not cover
   the error branches next to it.

## Reporting
- One finding per uncovered branch; group branches only when they share a line range.
- Cite the production line(s) of the branch, not the test file.
- Rationale: name the branch, the input that reaches it, and what a regression there
  would look like. Suggestion: the concrete test to add (input and expected outcome).
- Severity: WARNING by default. CRITICAL when the uncovered branch is a rejection or
  validation path guarding money, auth, or data integrity: deleting it would let bad
  input through while every test stays green.