# Order Scheduler Specification

## Purpose

Defines how due orders are picked up: verification timeouts, retries and the queue of one customer's orders.

## Requirements

### Requirement: Due orders are processed in batches
Every 5 minutes the scheduler SHALL process the orders whose next attempt is due, in batches of 20, one after another, until none is due. A batch SHALL hold at most one order per customer email, the oldest one, and SHALL skip customers with an order held by a run younger than 10 minutes or completed less than a minute ago.

#### Scenario: Verification timeout
- **WHEN** an unverified order is two hours old and the customer never clicked
- **THEN** the next scheduler run processes it

#### Scenario: Two orders of one customer due
- **WHEN** two orders of the same customer are due
- **THEN** the older one is processed and the newer one waits for a later run

### Requirement: A run can be started on demand
`POST /webhook/scheduler/run` with the configured key header SHALL run one scheduler pass and answer when it is done. A request without the key SHALL be refused.

#### Scenario: Wrong key
- **WHEN** the run webhook is called without the key
- **THEN** the request is refused and nothing is processed
