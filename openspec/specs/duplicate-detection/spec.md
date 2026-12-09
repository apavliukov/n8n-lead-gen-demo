# Duplicate Detection Specification

## Purpose

Defines how an order is classified against the customer's previous deals in the CRM, which is the only source of truth for duplicates.

## Requirements

### Requirement: The customer is found by email or phone
The detection SHALL search CRM contacts whose email or phone equals the order's. When several match, the contact that owns the order's email SHALL be chosen, otherwise the first match.

#### Scenario: Phone-only match
- **WHEN** the only matching contact has the order's phone and another email
- **THEN** that contact is used for the order

### Requirement: The latest deal decides the kind of duplicate
Among the deals of the matching contacts, the most recent one SHALL decide: no deal makes no duplicate, a deal younger than the site's threshold (30 days by default) makes a bad duplicate, an older one a good duplicate. A bad duplicate SHALL never be processed; a good duplicate's deal SHALL go to the duplicate stage.

#### Scenario: Deal 29 days old
- **WHEN** the customer's latest deal was created 29 days ago and the threshold is 30
- **THEN** the order is a bad duplicate

#### Scenario: Deal 31 days old
- **WHEN** the customer's latest deal was created 31 days ago
- **THEN** the order is a good duplicate

### Requirement: An order's own deal is not a duplicate
A deal whose order number equals the order being checked SHALL be recognized as the order's own deal, left out of the classification and reported, so that a retry after a crash between creating the deal and recording it does not create a second deal.

#### Scenario: Retry after a crash
- **WHEN** a retry finds a deal with its own order number created a minute ago
- **THEN** the order is not a duplicate and the existing deal is recorded instead of a new one
