### mocking-smells
Apply when tests in the diff use mocks, stubs, spies, or fakes (vi.mock, vi.fn, vi.spyOn, hand-written fakes). Flag every test whose doubles stop it from verifying real behaviour: mocking the unit under test, asserting only on mocks, or mocking code you do not own.

# Mocking smells

A test double should isolate the unit from slow or uncontrollable collaborators. It
must never replace the behaviour the test is meant to verify. Flag these patterns.

## 1. Mocking the unit under test
- `vi.mock` or `vi.spyOn(...).mockReturnValue` on the module or function the test is
  named after, or on its internal helper, so the assertion checks the mock's value.
- A partial module mock that replaces the very helper holding the logic under test.

## 2. Asserting on mocks only
- The only assertions are `toHaveBeenCalled` / `toHaveBeenCalledWith` on doubles,
  with nothing about the unit's return value, thrown error, or resulting state.
- Interaction checks are fine when the side effect is the point (a refund created,
  an email sent), but then assert the arguments, and also test the case where the
  call must NOT happen.

## 3. Mocking what you don't own
- Mocking a third-party API directly (Stripe, octokit, `fetch`, `fs`, the Drizzle
  query builder) with hand-shaped responses that may not match reality. Prefer a
  thin adapter you own and mock that, or a real local instance (testcontainers).
- Chained query-builder mocks (`select().from().where()` returning canned rows) that
  cannot fail when the query itself is wrong.

## 4. Doubles that drift
- A fake that behaves unlike the real dependency on the path the test relies on:
  it never throws, ignores its arguments, or returns the same object every call.

## Reporting
- Cite the test lines where the double is set up or the mock-only assertion is made.
- Rationale: which wrong implementation would still pass. Suggestion: what to assert
  instead, or which real collaborator to use.
- Severity: WARNING when the mocking leaves the changed behaviour effectively
  untested; SUGGESTION for hygiene.