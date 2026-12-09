## 1. Spam check decides whether an order is flagged

- [x] 1.1 Add unit cases in `tests/unit/code-nodes.test.mjs` for the spam check's `Verdict` node:
  - spam above the threshold is flagged
  - spam exactly at the threshold is flagged
  - spam below the threshold is not flagged
  - `ok` and `suspicious` are never flagged
  - a configured threshold (0.6) is used
  - a missing threshold gives 0.8
  - invalid thresholds (`"high"`, `"0.7"`, -0.1, 1.5, `null`) give 0.8
  - spam without a numeric confidence is flagged

  Verify that these cases fail.
- [x] 1.2 Replace the `Verdict` Set node in `workflows/spam-check.json` with a Code node of the same name and id that returns `{ verdict, confidence, threshold, flagged }`. Verify with `scripts/test.sh`: the cases from 1.1 pass.

## 2. HubSpot step routes on the flag

- [x] 2.1 Update the `spamStages` cases and the note case in `tests/unit/code-nodes.test.mjs` so they pass `flagged` and `threshold`. Add these cases:
  - an unflagged `spam` verdict stays in the normal stage
  - an unflagged `spam` verdict on a good duplicate goes to the duplicate stage
  - the note reads `spam (confidence 0.92, flagged at threshold 0.8)`
  - the note reads `spam (confidence 0.45, below threshold 0.8)`
  - the `ok` note doesn't change

  Verify that the new cases fail.
- [x] 2.2 Change `HubSpot data` in `workflows/step-hubspot.json` to route on `spam?.flagged` and write the new note. Verify that `scripts/test.sh` passes.

## 3. End to end

- [x] 3.1 Extend the TypeSafe route in `tests/stub/server.mjs` so a first name `spam-<confidence>` answers `spam` with that confidence. Verify that the existing e2e cases are unaffected (step 3.3).
- [x] 3.2 Add e2e cases in `tests/e2e/pipeline.test.mjs`:
  - an order rated `spam-0.45` goes to the normal stage with the note `below threshold 0.8`
  - the existing spam case asserts `flagged at threshold 0.8`
  - with `spam_threshold` 0.4 set in the site's TypeSafe settings, an order rated `spam-0.45` goes to the spam stage. Restore the setting afterwards.
- [x] 3.3 Run `scripts/stand.sh up && scripts/stand.sh test && scripts/stand.sh down` and verify that all e2e cases pass.

## 4. Docs

- [x] 4.1 Update `README.md`:
  - In the design decision "An AI classifier flags junk orders, a person decides", describe the threshold, its per-site setting and the 0.8 default.
  - Remove the known limitation "The spam verdict is the most probable option, without a threshold".
  - Add a known limitation: the 0.8 default isn't based on any data.
  - In the HubSpot setup step, mention `spam_threshold`.

  Verify that `rg -n "without a threshold" README.md` finds nothing.
- [x] 4.2 Run `scripts/test.sh` and the full stand suite (`scripts/stand.sh up && scripts/stand.sh test && scripts/stand.sh down`), and verify that both pass.
