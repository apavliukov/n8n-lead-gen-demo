## Context

The `Spam check` workflow classifies the order (`Classify`), stores the full answer (`Save verdict`, `provider_records` type `spam_check`) and returns `{ verdict, confidence }` from the `Verdict` Set node. The `HubSpot data` Code node in `Step: HubSpot` chooses the stage with `spam?.verdict === 'spam' && order.hubspot_spam_stage` and writes the note. The claim query in `Order processing` already passes each provider's settings as `order.providers.<type>.settings`, so the TypeSafe settings reach the spam check with no schema change.

## Goals / Non-Goals

**Goals:**
- The spam check owns the meaning of "flagged". The HubSpot step only uses the flag.
- The rule can be unit-tested from the export, as AGENTS.md requires for a decision with branches.

**Non-Goals:**
- Flagging near-spam `suspicious` verdicts through `probabilities.spam`.
- A threshold per product.
- Moving existing deals when a threshold changes.
- Logging or alerting on an invalid setting.

## Decisions

**The `Verdict` Set node becomes a Code node** in `workflows/spam-check.json`. It keeps its name and id, so its connection from `Save verdict` and the sub-workflow's return value stay as they are. It reads `answers.verdict` from `Classify` and `providers.typesafe.settings.spam_threshold` from `Start`, and returns `{ verdict, confidence, threshold, flagged }`, with `threshold` null unless the verdict is `spam`: the threshold is present only when it applied, so `HubSpot data` needn't know which verdicts it governs.
- A valid threshold is `typeof value === 'number' && value >= 0 && value <= 1`. Anything else becomes 0.8. A numeric string such as `"0.7"` is invalid on purpose: settings are JSON, and the number type is the contract.
- `flagged = verdict === 'spam' && (confidence is not a number || confidence >= threshold)`. A `spam` verdict whose confidence is missing keeps going to review, as it did before the threshold existed.
- *Alternative:* compute the flag in `HubSpot data`. Rejected because the HubSpot step would then need to know the classifier's settings, and every future consumer of the verdict would have to repeat the rule.

**`HubSpot data` routes on `spam?.flagged`** in `workflows/step-hubspot.json`. The existing guards stay: there is no spam stage when `hubspot_spam_stage` is null, and the spam stage wins over the duplicate stage. The note becomes:
- when `threshold` is present: `Spam check: spam (confidence C, flagged at threshold T)` or `... below threshold T)`, with T printed as configured, not rounded, so the note never contradicts the comparison;
- otherwise: unchanged, `Spam check: <verdict> (confidence C)`.

The `not checked` and `failed` results don't have `flagged`, so they take the normal path as before.

**The threshold is not stored separately.** The `spam_check` record keeps the raw answer only. The threshold in force is visible in the deal note, and a re-run under a new threshold replaces both. *Alternative:* add the threshold to the stored response. Rejected because that mixes our configuration into the classifier's answer for little gain.

**The stub lets a test choose the confidence.** In `tests/stub/server.mjs`, a first name `spam-0.45` answers `choice: 'spam'` with `confidence: 0.45`. The bare names `spam`, `suspicious` and `jev-down` keep their current behaviour, so the existing e2e cases don't change. The seeded threshold stays missing (`{}` in `db/seed.sql`), so the e2e cases prove the default.

## Risks / Trade-offs

- [The 0.8 default isn't based on any data, so real spam with a modest confidence now reaches the normal stage] → It is configurable per site, and the stored answers in `provider_records` allow tuning later. The README records this as a known limitation.
- [A mistyped setting falls back to the default silently, so nobody notices] → Accepted. The deal note shows the threshold that was actually used.

## Migration Plan

Deploy as usual: import the two changed workflows. There is no schema or seed change. Sites without `spam_threshold` get 0.8 at once, so `spam` verdicts below 0.8 stop going to the spam stage from the next run on. To roll back, re-import the previous workflow exports.
