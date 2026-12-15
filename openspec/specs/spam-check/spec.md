# Spam Check Specification

## Purpose

Defines how a classification model rates an order form before its deal is created, and what the rating may change.

## Requirements

### Requirement: The check runs only where it is enabled
The spam check SHALL run only for sites with an active TypeSafe provider. It SHALL send the classifier the first and last name, email, street, house number, postal code and city, and nothing else from the order.

#### Scenario: Site without the provider
- **WHEN** an order of a site without a TypeSafe provider is processed
- **THEN** no classification request is sent and the order has no verdict

### Requirement: The verdict is one of three options
The classifier SHALL be asked to choose `ok`, `suspicious` or `spam`. The chosen option and its confidence SHALL be the verdict; the full answer, probabilities included, SHALL be stored with the order and replaced by the answer of a later run.

#### Scenario: Verdict stored
- **WHEN** the classifier answers `ok` with confidence 0.93
- **THEN** the order's spam check record holds the answer and the verdict is `ok` (0.93)

### Requirement: A flagged order sends the deal to review
An order SHALL be flagged when its verdict is `spam` and the verdict's confidence is at or above the site's spam threshold, or is not a number. A flagged order SHALL put the deal into the product's spam stage when one is configured, ahead of the duplicate stage. An order that is not flagged, including one with a `spam` verdict below the threshold, SHALL leave the deal on its normal path. Every verdict SHALL be noted in the deal description with its confidence. A `spam` verdict's note SHALL also give the threshold and say whether the order was flagged.

#### Scenario: Spam
- **WHEN** an order is rated `spam` with confidence 0.92, the site's threshold is 0.8 and the product has a spam stage
- **THEN** the deal is created in the spam stage and its description notes `spam (confidence 0.92, flagged at threshold 0.8)`

#### Scenario: Spam at the threshold
- **WHEN** an order is rated `spam` with confidence exactly equal to the site's threshold
- **THEN** the order is flagged

#### Scenario: Spam below the threshold
- **WHEN** an order is rated `spam` with confidence 0.45 and the site's threshold is 0.8
- **THEN** the deal is created in the normal stage, or the duplicate stage for a good duplicate, and its description notes `spam (confidence 0.45, below threshold 0.8)`

#### Scenario: Spam without a confidence
- **WHEN** an order is rated `spam` and the answer has no numeric confidence
- **THEN** the order is flagged

#### Scenario: Flagged without a spam stage
- **WHEN** an order is flagged and its product has no spam stage
- **THEN** the deal is created in the normal stage with the verdict noted

#### Scenario: Suspicious
- **WHEN** an order is rated `suspicious`
- **THEN** the deal is created in the normal stage with the verdict noted

### Requirement: The spam threshold is set per site
Each site SHALL have a spam threshold, a number in [0, 1], set in the settings of its TypeSafe provider. When the setting is missing or is not a number in [0, 1], the threshold SHALL be 0.8, with no error and no alert. The threshold in force when an order is checked SHALL decide whether it is flagged. A later change of the threshold SHALL NOT move deals that already exist.

#### Scenario: Configured threshold
- **WHEN** the site's TypeSafe settings hold `spam_threshold` 0.6 and an order is rated `spam` with confidence 0.65
- **THEN** the order is flagged

#### Scenario: Missing threshold
- **WHEN** the site's TypeSafe settings have no `spam_threshold`
- **THEN** the threshold is 0.8

#### Scenario: Invalid threshold
- **WHEN** the site's `spam_threshold` is `"high"`, negative or above 1
- **THEN** the threshold is 0.8 and the order is processed normally

### Requirement: The check never blocks an order
When the classifier fails or is unreachable, processing SHALL continue without a verdict and the deal SHALL take its normal path. The failure SHALL be reported to Telegram as a failed execution, and the deal description SHALL note `Spam check: unavailable`. An order of a site without an active TypeSafe provider SHALL get no spam check note.

#### Scenario: Classifier down
- **WHEN** the classification request fails
- **THEN** the deal is created in the normal stage, its description notes `Spam check: unavailable`, the order is completed and a Telegram message names the spam check workflow and the error

#### Scenario: Check switched off
- **WHEN** an order of a site without an active TypeSafe provider is processed
- **THEN** the deal description has no spam check note and no alert is sent
