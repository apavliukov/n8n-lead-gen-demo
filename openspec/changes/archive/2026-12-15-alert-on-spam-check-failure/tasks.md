## 1. Note on the deal

- [x] 1.1 Add unit cases to `tests/unit/code-nodes.test.mjs` for the `Step: HubSpot` mapping: `spam` with `error` gives `Spam check: unavailable`, and `{ checked: false }` gives no note (proof: the unit suite fails first)
- [x] 1.2 Change the mapping Code node in `workflows/step-hubspot.json` so the unit cases pass

## 2. Alert

- [x] 2.1 Change the `jev-down` e2e case in `tests/e2e/pipeline.test.mjs`: the deal notes `Spam check: unavailable`, the order is completed, and the stub received a Telegram message that names `Spam check` (proof: the e2e case fails first)
- [x] 2.2 Set `settings.errorWorkflow` of `workflows/spam-check.json` to the `Error alert` id and make the e2e case pass on the stand. If no alert arrives, use the fallback in design.md

## 3. Docs and suites

- [x] 3.1 Update README.md: the design decision "An AI classifier flags junk orders, a person decides" (what happens when the model is unavailable)
- [x] 3.2 Run `scripts/test.sh` and `scripts/stand.sh up && scripts/stand.sh test && scripts/stand.sh down`
