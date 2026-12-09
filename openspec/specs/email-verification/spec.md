# Email Verification Specification

## Purpose

Defines how a customer confirms an email address and what a confirmation releases.

## Requirements

### Requirement: Verification belongs to the address
Opening `GET /webhook/verify-email?token=<token>` with the verification token of an order SHALL mark that order's email address as verified, for all later orders of the address as well. The customer SHALL be redirected to the verified page of the order's site. Clicking the link again SHALL redirect in the same way and change nothing.

#### Scenario: First click
- **WHEN** a customer opens the link from the verification email
- **THEN** the address is stored as verified and the browser is redirected to the site's verified page

#### Scenario: Later order of a verified address
- **WHEN** the same customer submits another order
- **THEN** no verification email is sent

### Requirement: A click releases the waiting orders
The click SHALL make every order of the address that is still waiting for its first attempt due at once, except blocked orders, bad duplicates and completed ones. The oldest released order SHALL be processed immediately; the rest SHALL be left to the scheduler. An order that has already been tried SHALL keep its retry schedule.

#### Scenario: Two waiting orders
- **WHEN** a customer with two unverified orders clicks the link
- **THEN** the older order is processed at once and the newer one is picked up by the scheduler

### Requirement: An invalid link is refused
A token that is malformed or belongs to no order SHALL be answered with 404 and a "Link is not valid" page, and SHALL change nothing.

#### Scenario: Unknown token
- **WHEN** someone opens the verification URL with a random UUID
- **THEN** the answer is 404 and no address is verified
