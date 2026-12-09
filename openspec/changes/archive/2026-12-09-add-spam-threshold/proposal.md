## Why

The spam check takes the classifier's most probable option as the verdict, with no threshold. A form rated `spam` at 0.45 confidence goes to the review stage just like one rated 0.98, so borderline orders wait for a person for no good reason. The stored answers already include the confidence, so a threshold costs nothing to add.

## What Changes

- An order is **flagged** only when its verdict is `spam` and the verdict's confidence is at or above the site's **spam threshold**. Only a flagged order's deal goes to the spam stage, and only when the product has a spam stage, as today.
- The verdict itself stays exactly what the classifier answered. The threshold decides the routing only.
- The threshold is set per site, as `spam_threshold` in the TypeSafe provider's `site_providers.settings`. The default is 0.8. A missing or invalid value (anything other than a number in [0, 1]) silently falls back to the default.
- The deal note for a `spam` verdict names the threshold and the outcome: `Spam check: spam (confidence 0.92, flagged at threshold 0.8)` or `Spam check: spam (confidence 0.45, below threshold 0.8)`. The notes for `ok` and `suspicious` don't change.
- A threshold change affects only orders checked after it. Deals that already exist don't move.
- `GLOSSARY.md` defines **verdict**, **spam threshold** and **flagged** (written during the grilling session).

## Capabilities

### New Capabilities

### Modified Capabilities
- `spam-check`: a `spam` verdict sends the deal to review only when it reaches the site's spam threshold. The threshold is configured per site and noted on the deal.

## Impact

- `workflows/spam-check.json`: a new Code node decides whether the order is flagged and returns the threshold.
- `workflows/step-hubspot.json`: `HubSpot data` routes on `flagged` and writes the new note.
- `tests/stub/server.mjs`: the classifier stub lets a test choose the confidence.
- `tests/unit/code-nodes.test.mjs`, `tests/e2e/pipeline.test.mjs`: new cases.
- `README.md`:
  - The design decision "An AI classifier flags junk orders, a person decides" mentions the threshold.
  - The known limitation "The spam verdict is the most probable option, without a threshold" is removed.
  - A new limitation records that the 0.8 default isn't based on any data.
- No schema change: `site_providers.settings` already reaches the spam check as `order.providers.typesafe.settings`.
