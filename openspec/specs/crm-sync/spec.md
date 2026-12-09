# CRM Sync Specification

## Purpose

Defines how an order becomes a HubSpot contact and deal.

## Requirements

### Requirement: The contact is identity and is never updated
When the duplicate detection found a contact, the deal SHALL be attached to it unchanged. Otherwise a contact SHALL be created with the order's email, first and last name, phone, birth date and birth place. The pipeline SHALL NOT update an existing contact.

#### Scenario: Returning customer with a new address
- **WHEN** a known customer orders with a different street
- **THEN** the existing contact keeps its data and the new deal carries the new address

### Requirement: The deal is a snapshot of the order
The deal SHALL carry the order number, product, amount, pipeline, the landing page domain, the client IP, the order's email and phone, address, IBAN and ID document data, and a description naming the previous deal. Its stage SHALL be the spam stage for a `spam` verdict, otherwise the duplicate stage for a good duplicate, otherwise the product's normal stage.

#### Scenario: Good duplicate
- **WHEN** an order is a good duplicate without a spam verdict
- **THEN** its deal is created in the product's duplicate stage

### Requirement: The deal step is mandatory and recorded once
The contact and the deal SHALL be recorded for the order once created; a recorded deal SHALL never be created again. A run that finds the order's own deal in the CRM SHALL record it instead of creating one.

#### Scenario: Retry after the deal exists
- **WHEN** an order with a recorded deal is processed again
- **THEN** no contact or deal is created
