## Why

When TypeSafe fails or cannot be reached, the order goes on without a verdict, as it should, but nobody hears about it. The orchestrator tolerates the failed `Spam check` call, and the `Spam check` workflow has no error workflow, so the "every failed execution is reported" rule in failure-alerts does not hold for it. The deal also looks the same as one from a site where the check is switched off, so a manager cannot tell that the order was never checked.

## What Changes

- A failed spam check is reported to Telegram through the shared error alert, like any other failed execution. The order is still processed normally.
- The deal description of an order whose spam check failed says `Spam check: unavailable`.
- A site without an active TypeSafe provider still gets no spam check note.
- README, design decision "An AI classifier flags junk orders, a person decides": the sentence about an unavailable model now also says that the failure is reported and noted on the deal.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `spam-check`: "The check never blocks an order" now also requires the failure to be reported and noted on the deal.

## Impact

- `workflows/spam-check.json`: error workflow setting.
- `workflows/step-hubspot.json`: the deal note handles a failed check.
- `tests/unit/code-nodes.test.mjs`, `tests/e2e/pipeline.test.mjs`: the `jev-down` case.
- README: the design decision above. The stub already has the failing classifier (`jev-down`) and the Telegram route, so it does not change.
