# Meta Conversion Event Specification

## Purpose

Defines how a purchase from paid Facebook traffic is reported to the Meta Conversions API.

## Requirements

### Requirement: Paid orders are reported once
A `Purchase` event SHALL be sent for an order with the source `facebook` when the site's Meta provider has a pixel id, once per order. Other orders SHALL skip the step as done. The site's `test_event_code`, when set, SHALL be sent along.

#### Scenario: Direct traffic
- **WHEN** an order with the source `direct` is processed
- **THEN** no event is sent

### Requirement: Personal data is hashed as Meta prescribes
The event SHALL carry the order id as event id, the order time, the source URL, the price in EUR, and the customer's email, phone, first and last name, birth date, city and postal code normalized and SHA-256 hashed. IP address, user agent and the click cookies SHALL be sent as they are.

#### Scenario: Email in the event
- **WHEN** the event for `Max@Example.com` is built
- **THEN** it carries the SHA-256 hex digest of `max@example.com`, not the address
