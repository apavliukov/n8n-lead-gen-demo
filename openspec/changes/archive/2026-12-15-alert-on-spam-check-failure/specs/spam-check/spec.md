## MODIFIED Requirements

### Requirement: The check never blocks an order
When the classifier fails or is unreachable, processing SHALL continue without a verdict and the deal SHALL take its normal path. The failure SHALL be reported to Telegram as a failed execution, and the deal description SHALL note `Spam check: unavailable`. An order of a site without an active TypeSafe provider SHALL get no spam check note.

#### Scenario: Classifier down
- **WHEN** the classification request fails
- **THEN** the deal is created in the normal stage, its description notes `Spam check: unavailable`, the order is completed and a Telegram message names the spam check workflow and the error

#### Scenario: Check switched off
- **WHEN** an order of a site without an active TypeSafe provider is processed
- **THEN** the deal description has no spam check note and no alert is sent
