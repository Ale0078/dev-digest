### corner-case-checklist
Apply when the diff adds or changes logic that consumes inputs (numbers, strings, collections, dates, concurrent requests). Check the tests against every row of the corner-case checklist that is relevant to each input, test every new comparison at its exact limit, and report the relevant cases no test covers.

# Corner-case checklist

For each input the changed code accepts, decide which rows below are relevant to its
type and meaning, then look for a test in the diff for each relevant row. Skip rows
that cannot apply (no unicode case for an integer id). Report a missing case only
when the code plausibly behaves differently for it.

| Category | Cases to look for |
|---|---|
| Empty | `''`, `[]`, `{}`, a collection of one, an empty page |
| Null / absent | `null`, `undefined`, a missing optional field, `NaN` |
| Boundary | exactly at each limit the code compares against, one below, one above; `0`; negative values; first and last valid index |
| Overflow / precision | very large values, `Number.MAX_SAFE_INTEGER`, fractions where integers are expected (cents, counts), float rounding |
| Unicode | multi-byte and combining characters, emoji, RTL text, length vs byte size, case folding |
| Concurrency | two concurrent calls on the same record, retries, double submit, failure halfway through |
| Time zones / time | DST transitions, UTC vs local time, end of month, leap day, midnight |

## Boundaries come first
For every comparison the diff introduces against a limit (`<`, `<=`, `>`, `>=`,
`===`), the tests must include the value exactly at the limit and one on each side.
An off-by-one (`>` vs `>=`) passes every test that stays away from the limit.

## Reporting
- One finding per input or per comparison; list the missing cases in the rationale
  and cite the line of the comparison or the input handling.
- Suggest concrete test values (for example `amount = max`, `max + 1`, `0`, `-1`).
- Severity: WARNING for an untested boundary on a limit that guards money, auth, or
  data integrity; SUGGESTION otherwise.