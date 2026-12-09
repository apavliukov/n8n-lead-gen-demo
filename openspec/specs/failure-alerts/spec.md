# Failure Alerts Specification

## Purpose

Defines how the team learns about failures: every failed execution, and every order that ran out of attempts.

## Requirements

### Requirement: Every failed execution is reported
A failed execution of any pipeline workflow SHALL be reported to Telegram at once with the workflow name, the last executed node, the error message and description (shortened) and a link to the execution.

#### Scenario: Provider down
- **WHEN** a step fails because HubSpot answers 500
- **THEN** a Telegram message names the workflow, the node and the error

### Requirement: An order out of attempts is reported once
An order that is not completed, has nothing scheduled and whose last claim is older than 10 minutes SHALL be reported to Telegram by the scheduler with the order number, the attempts, the site and the customer email. It SHALL be marked as reported before the message is sent and SHALL NOT be reported again.

#### Scenario: Sixth attempt failed
- **WHEN** the sixth run of an order fails and 10 minutes pass
- **THEN** the next scheduler run reports it once, and later runs do not
