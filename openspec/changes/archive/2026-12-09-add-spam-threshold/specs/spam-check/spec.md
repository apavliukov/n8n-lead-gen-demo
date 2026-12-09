## RENAMED Requirements

- FROM: `### Requirement: A spam verdict sends the deal to review`
- TO: `### Requirement: A flagged order sends the deal to review`

## MODIFIED Requirements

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

## ADDED Requirements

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
