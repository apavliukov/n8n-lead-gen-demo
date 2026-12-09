# Order Processing Specification

## Purpose

Defines one processing run of an order: who may run it, the order of the steps, how failures are retried and when the order is complete.

## Requirements

### Requirement: A run claims the order first
A run SHALL start by claiming the order. The claim SHALL fail, and the run SHALL do nothing, when the order is blocked, a bad duplicate, completed, or held by another run whose claim is younger than 10 minutes. A claim older than 10 minutes SHALL count as a crashed run and MAY be taken over.

#### Scenario: Concurrent runs
- **WHEN** two runs start for the same order at the same time
- **THEN** only one of them processes it

### Requirement: Retries are scheduled at claim time
Each claim SHALL count an attempt and schedule the next one before any work: 15 minutes, 1 hour, 3 hours, 12 hours and 24 hours after the 1st to 5th claim. After the 6th claim nothing SHALL be scheduled. A completed run SHALL clear the schedule; a failed or crashed run SHALL need no cleanup, the order comes due again.

#### Scenario: First attempt fails
- **WHEN** a provider fails during the first run of an order
- **THEN** the order is due again 15 minutes after the claim

### Requirement: One customer's orders are processed one at a time
An order SHALL NOT be claimed while another order with the same email is held by a run younger than 10 minutes or was completed less than a minute ago, so that the CRM search can see the previous deal.

#### Scenario: Second order right after the first
- **WHEN** a customer's second order comes due 20 seconds after the first was completed
- **THEN** it is not claimed until a minute has passed

### Requirement: The CRM deal comes before every other step
Until the order's deal exists, a run SHALL check for duplicates, stop and mark the order as a bad duplicate when the check says so, run the spam check, and then create the contact and the deal. If the deal step fails, the run SHALL stop before any other step. Once the deal exists, later runs SHALL skip straight to the remaining steps.

#### Scenario: Recent deal found during processing
- **WHEN** the duplicate detection classifies an order as a bad duplicate during processing
- **THEN** the order is marked as such, unscheduled, and no deal or email is created

### Requirement: The remaining steps fail independently
After the deal, the order email step and the Meta event step SHALL each run even when the other fails. The order SHALL be completed only when no step failed; otherwise the run SHALL end with an error that names every failed step and its message, and a retry SHALL repeat only the steps that have no record yet.

#### Scenario: Email fails, Meta succeeds
- **WHEN** the SMTP server refuses the order email and the Meta event is accepted
- **THEN** the order stays incomplete, the run fails naming the order email step, and the retry sends only the email
