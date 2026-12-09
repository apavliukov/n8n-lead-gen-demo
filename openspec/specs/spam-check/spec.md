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

### Requirement: A spam verdict sends the deal to review
A `spam` verdict SHALL put the deal into the product's spam stage when one is configured, ahead of the duplicate stage. Every verdict SHALL be noted in the deal description with its confidence. `ok` and `suspicious` SHALL leave the deal on its normal path.

#### Scenario: Spam
- **WHEN** an order is rated `spam` and its product has a spam stage
- **THEN** the deal is created in the spam stage and its description notes the verdict

#### Scenario: Suspicious
- **WHEN** an order is rated `suspicious`
- **THEN** the deal is created in the normal stage with the verdict noted

### Requirement: The check never blocks an order
When the classifier fails or is unreachable, processing SHALL continue without a verdict and the deal SHALL take its normal path.

#### Scenario: Classifier down
- **WHEN** the classification request fails
- **THEN** the deal is created in the normal stage and the order is completed
