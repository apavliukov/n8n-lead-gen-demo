# Order Intake Specification

## Purpose

Defines how a landing page submits an order: what is validated, how a repeated submission is recognized, what the landing page is told, and what happens next to a new order.

## Requirements

### Requirement: Orders are validated before they are saved
The intake SHALL accept an order on `POST /webhook/orders` only when the site token is known, the product belongs to that site, and every common field (idempotency key, first and last name, email, phone, street, house number, postal code, city) and every field the product lists as required is present. The email SHALL have the form `local@domain.tld`, the phone SHALL be in international format, an IBAN SHALL have a valid format and a birth date SHALL be a real `DD.MM.YYYY` date in the past. The honeypot field `special_terms` SHALL be empty. An invalid order SHALL be answered with 422 and an error per field and SHALL NOT be saved.

#### Scenario: Missing required field
- **WHEN** a landing page posts an order without a city
- **THEN** the answer is 422 with `errors.city = "required"` and no order is saved

#### Scenario: Unknown site token
- **WHEN** a landing page posts an order with a token no site has
- **THEN** the answer is 422 with `errors.token = "unknown site"`

#### Scenario: Honeypot filled
- **WHEN** an order arrives with `special_terms` set
- **THEN** the answer is 422 with `errors.special_terms = "must be empty"`

#### Scenario: Impossible birth date
- **WHEN** an order arrives with the birth date `31.02.1990`
- **THEN** the answer is 422 with `errors.birth_date = "invalid"`

### Requirement: Input is normalized
The intake SHALL store the email lowercased, the phone without spaces, brackets, dots and dashes, the IBAN uppercased without spaces, and the birth date as `YYYY-MM-DD`. Service fields (token, terms, honeypot, idempotency key, client IP, user agent) SHALL be kept out of the form payload; the client IP, user agent and UTM parameters SHALL be stored as order meta, UTM parameters taken from the body or else from the original URL. An order with a Facebook click id in the original URL or a Meta click cookie SHALL get the source `facebook`, any other order the source `direct`.

#### Scenario: Paid traffic
- **WHEN** an order's original URL carries `fbclid`
- **THEN** the order is saved with the source `facebook`

### Requirement: A repeated submission returns the same order
An order SHALL be identified by its site and idempotency key. A submission with a pair that already exists SHALL NOT create an order, SHALL NOT consume an order number and SHALL get the same answer as the first one; it SHALL NOT trigger processing or a verification email again. Two simultaneous submissions with the same pair SHALL end with one order.

#### Scenario: Replay
- **WHEN** the landing page posts the same order twice with the same idempotency key
- **THEN** both answers carry the same `order_id` and only one order exists

### Requirement: Underage customers are blocked
An order whose birth date makes the customer younger than 18 SHALL be saved as blocked and answered as a normal success. A blocked order SHALL never be processed and SHALL get no verification email.

#### Scenario: Customer aged 17
- **WHEN** an order arrives from a customer who is 17
- **THEN** the answer is a success, the order is stored as blocked and nothing is sent

### Requirement: The landing page learns about a recent duplicate at once
For a new order that is not blocked, the intake SHALL run the duplicate detection before answering. A bad duplicate SHALL be stored as such, never processed, and answered with `{ status: "success", order_id, is_duplicate: true }`. Any other order SHALL be answered with `is_duplicate: false`, a good duplicate included.

#### Scenario: Recent deal in the CRM
- **WHEN** a customer with a deal created 3 days ago submits a new order
- **THEN** the answer has `is_duplicate: true` and the order is never processed

### Requirement: A new order is processed or waits for verification
A new order that is not blocked and not a bad duplicate SHALL be processed at once when its email address is already verified. Otherwise the customer SHALL receive a verification email with a link carrying the order's secret verification token, and the order SHALL be scheduled for processing two hours after it was created.

#### Scenario: Verified address
- **WHEN** a customer whose address was verified earlier submits an order
- **THEN** no verification email is sent and the order is processed right away

#### Scenario: Unverified address
- **WHEN** a customer with an unverified address submits an order
- **THEN** a verification email is sent and the order is due two hours later
