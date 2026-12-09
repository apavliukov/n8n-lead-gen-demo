# Order Notifications Specification

## Purpose

Defines the email the customer receives once the order is in the CRM.

## Requirements

### Requirement: The customer is told the order was received
After the deal exists, a site with an active email provider SHALL send the customer an email with the order number, site name, product and price, from the site's sender address. The email SHALL be sent once per order; a retry SHALL NOT send it again once it is recorded.

#### Scenario: Order completed
- **WHEN** an order of a site with an email provider is processed
- **THEN** the customer receives one "order received" email naming the order number

#### Scenario: Site without an email provider
- **WHEN** an order of a site without an email provider is processed
- **THEN** no email is sent and the step counts as done
