## Context

`Order processing` calls the `Spam check` sub-workflow with `onError: continueRegularOutput`. When the `Classify` HTTP node fails, the sub-workflow execution fails, and the orchestrator goes on with an item that holds `error` instead of a verdict. `Step: HubSpot` gets that item as `spam` and writes a note only when `spam.verdict` is set, so a failed check and a disabled one (`Not checked`, `{ checked: false }`) both leave no note. Only the orchestrator, intake, verification, scheduler and duplicate check have `settings.errorWorkflow` set to `Error alert` (`Lfzblgzr3SwBwpsE`). The `Step:` workflows do not need it, because the orchestrator itself fails when a step fails.

## Goals / Non-Goals

**Goals:**
- A failed classification produces one Telegram alert, sent through the existing `Error alert` workflow.
- The deal shows that the order was not checked.

**Non-Goals:**
- Retrying the classifier, or re-checking the order on a later run. A retry would hold up the deal for the length of an outage.
- A HubSpot property for the verdict, to filter by it. That is a separate change.

## Decisions

**Alert: set `errorWorkflow` on `Spam check`.** n8n runs a workflow's error workflow for a failed execution of that workflow, also when the workflow ran as a sub-workflow. The alert then has the same format as every other one (workflow `Spam check`, node `Classify`, error, link), and no new Telegram node is added. Considered instead: an error branch on `Classify` with its own Telegram node. That duplicates the formatting of `Error alert` and turns a failed execution into a successful one, which hides it in the n8n execution list. If the stand shows that n8n does not run the error workflow of a sub-workflow, this is the fallback, and the e2e case decides.

**Note: decided in the `Step: HubSpot` mapping Code node.** The node already builds the description from `spam`. An item with `error` means the check ran and failed, which gives `Spam check: unavailable`. `checked: false` or no item gives no note. The decision stays in one Code node, so a unit case can cover it. Considered instead: having `Spam check` return `{ unavailable: true }` from an error branch. That needs the same error branch as above, for no gain.

## Risks / Trade-offs

- [An outage produces one alert per order] → This matches the known limitation "Error alerts are not deduplicated". It is acceptable at landing-page volumes.
- [The shape of the error item is n8n's internal one] → The Code node checks only that `error` is present, not its fields.
