# Lead generation pipeline on n8n

An order processing pipeline for landing pages, built on self-hosted n8n and Postgres.
A landing page posts an order form to a webhook; the pipeline validates it, verifies the
customer's email address, detects duplicates in the CRM, flags junk orders with an AI
classifier, creates the contact and the deal,
notifies the customer, reports the conversion to Meta and retries anything that failed.

It is a port of a production Laravel system to n8n, reduced to the parts that matter:
HubSpot as the CRM, transactional email, the Meta Conversions API and Telegram alerts.

## How an order flows

```mermaid
flowchart TD
    L[Landing page] -->|POST /webhook/orders| I[Order intake]
    I -->|validation errors| R422[422 with field errors]
    I --> S[(orders)]
    I -->|recent deal in HubSpot| RD[success, is_duplicate: true]
    I -->|address already verified| P[Order processing]
    I -->|address not verified| M[Verification email]
    M -->|GET /webhook/verify-email| V[Email verification]
    V -->|oldest waiting order| P
    T[Scheduler, every 5 min] -->|due: 2 h timeout, retries, queue| P
    P --> D{Duplicate check}
    D -->|deal younger than 30 days| X[Marked bad duplicate, stop]
    D --> K[AI spam check: TypeSafe Jev classifier]
    K -->|not flagged, or no verdict| H[HubSpot contact + deal]
    K -->|flagged as spam: review stage| H
    H --> E[Order received email]
    E --> F[Meta Purchase event]
    F --> C[Completed]
    T -->|out of attempts| A[Telegram alert]
```

| Workflow | Trigger | Job |
|---|---|---|
| Order intake | `POST /webhook/orders` | Validate, save idempotently, pre-check for duplicates, answer the landing page, start processing or send the verification email |
| Email verification | `GET /webhook/verify-email` | Mark the address verified, release its waiting orders, redirect to the site's page |
| Order processing | called by the other three | Orchestrator: claim the order, decide on duplicates, call the steps, complete the order |
| Step: HubSpot | called by processing | Create the contact and the deal; mandatory, a failure stops the run |
| Step: Order email, Step: Meta event | called by processing | One provider action each: decide whether it applies, perform it, record it |
| Duplicate check | called by intake and processing | Find the customer in HubSpot by email or phone and classify the latest deal |
| Spam check | called by processing | Ask an AI classification model (TypeSafe Jev) whether the form looks like a real order |
| Scheduler | every 5 minutes, or `POST /webhook/scheduler/run` with a key | Process due orders in batches, alert about orders that ran out of attempts |
| Error alert | failed execution of any workflow above | Report the workflow, node, error and execution link to Telegram |
| HubSpot setup | manual, once per account | Create the custom deal and contact properties |

The orchestrator, `Order processing`, on the n8n canvas: the main line on top; the duplicate
decision, the AI spam check and the HubSpot step below it.

![Order processing workflow](assets/order-processing.png)

## Design decisions

**State is a set of facts, not a status column.** An order has `blocked`, `duplicate`,
`completed_at`, `next_attempt_at`, `attempts`, `locked_at` and `failed_at`. One field,
`next_attempt_at`, drives everything the scheduler does: the 2-hour wait for the
verification click and the retry backoff are the same mechanism.

**Idempotency at two levels.** The landing page generates an `idempotency_key` per form
load; a repeated request returns the same order and the same answer. Inside processing,
every provider call writes a row to `provider_records` (unique per order and step), so a
retry skips the steps that already succeeded.

**Retries need no error handler.** Claiming an order schedules its next attempt up front
(15 min, 1 h, 3 h, 12 h, 24 h). A successful run clears it; a failed or crashed run needs no
cleanup, the order simply comes due again. After the sixth attempt the order is reported to
Telegram once.

**Two kinds of alerts.** Every failed execution is reported at once by a shared error
workflow, with the node and the error text. An order that ran out of attempts is reported
separately, once, as the case that needs a person.

**Provider actions are isolated steps.** Each one is a sub-workflow with the same contract:
it receives the claimed order, decides on its own whether it applies, performs the action
and records it. The duplicate decision is a business rule and stays in the orchestrator, which passes its
result to the HubSpot step. That step is mandatory: without a deal nothing else is sent. The
remaining steps are called in a row with errors tolerated, so a failing provider does not
hold back the others; the order is completed only when no step
failed, otherwise the run ends with an error that names the failed steps, and the retry
repeats only those. Adding a provider means one new workflow and one node in the chain.

![Step: Meta event workflow](assets/step-meta-event.png)

**An AI classifier flags junk orders, a person decides.** Before the deal is created, a
classification model (TypeSafe Jev) rates the form as `ok`, `suspicious` or `spam`. Jev
picks one of the options it was given and returns calibrated probabilities; it cannot
produce text, so there is nothing to parse and no room for a made-up answer. A `spam`
verdict flags the order only when its confidence reaches the site's threshold
(`spam_threshold` in the TypeSafe provider's `site_providers.settings`, 0.8 when missing or
invalid); a borderline one stays on the normal path instead of waiting for a person. A
flagged order only moves the deal to a separate review stage. The verdict and its confidence
are noted on every deal and stored, and a `spam` verdict's note also gives the threshold.
The check runs after the landing page has been answered, sends only the name, address and
email, and never blocks an order: if the model is unavailable, processing goes on without a
verdict, the deal notes `Spam check: unavailable` so a person knows it was not checked, and
the failure is reported like any failed execution. The classifier is not retried: waiting out
an outage would hold back the deal.

**HubSpot is the only source of truth for duplicates.** A previous deal younger than the
site's threshold (30 days) makes a bad duplicate that is never processed; an older one makes
a good duplicate whose deal goes to a separate stage. Orders of one customer are processed
one at a time, at least a minute apart, so the second one can find the first one's deal:
HubSpot's search shows a new deal 5 to 7 seconds after it is created
(`scripts/hubspot-lag.mjs` measures it).

**The contact is identity, the deal is a snapshot.** A HubSpot contact is created once and
never updated by the pipeline. Everything a customer can enter differently per order
(address, bank account, ID document, contact details) is stored on the deal. A public
webhook therefore cannot be used to overwrite an existing customer's data.

**Email verification belongs to the address.** Once an address is verified, later orders
from it are processed immediately. An unverified order is processed on the click or after
two hours, whichever comes first.

**Secrets live in n8n credentials, configuration in tables.** Sites, products and provider
settings are rows in the `leadgen` schema; in production a back-office app maintains them.
The repository holds no secrets.

## Repository layout

```
compose.yaml               n8n + Postgres (+ cloudflared with the tunnel profile, Mailpit with dev)
compose.test.yaml          disposable local test stand with stubbed providers
db/schema.sql              leadgen schema, idempotent, applied on every deploy
db/seed.sql                demo site, products and providers
workflows/                 workflow exports, one JSON file each
assets/                    screenshots for this README
landing/                   demo order form; a Cloudflare Worker that forwards it to the webhook
credentials.example.json   credential ids the workflows refer to, without secrets
scripts/deploy.sh          upload compose.yaml, recreate containers, apply the schema
scripts/export.sh          n8n -> workflows/ (through the n8n API)
scripts/import.sh          workflows/ -> n8n (through the n8n CLI in the container)
scripts/sql.sh             run a SQL statement on the server database
scripts/order.sh           send a test order with fresh data
scripts/test.sh            run the unit or e2e tests
scripts/stand.sh           start, test and remove the local test stand
scripts/hubspot-lag.mjs    measure how fast HubSpot's search sees a new deal
tests/unit/                Code nodes from the exports, run without n8n
tests/e2e/                 requests against a running instance
tests/stub/                stand-in for HubSpot, Meta, TypeSafe and Telegram
test-payloads/             example order payloads
```

n8n Community Edition keeps workflows in its database and has no built-in Git sync, so the
JSON exports are the versioned form: build in the editor, `scripts/export.sh`, commit.

## Running it

Requirements: a host with Docker Compose reachable over SSH, an HTTPS reverse proxy in
front of port 5678 for the editor, a Cloudflare Tunnel for public webhooks, and locally
`jq`, `curl` and Node 24.

1. **Server.** Copy `.env.example` to `.env` in the deploy directory on the server and fill
   it in. Set `COMPOSE_PROFILES=dev` to get Mailpit as a mail catcher.
   **Public webhooks.** Create a tunnel in Cloudflare Zero Trust (Networks → Tunnels), put
   its token into `TUNNEL_TOKEN` and add `tunnel` to `COMPOSE_PROFILES`. On the tunnel's
   public hostname set the path `^/webhook(-test)?/` and the service `http://n8n:5678`;
   every other path gets the tunnel's default 404, so the editor and the REST API stay
   reachable only through `N8N_EDITOR_URL`. `N8N_PUBLIC_URL` is that hostname: n8n builds
   webhook URLs from it, including the ones it registers with Telegram.
2. **Stack and database.** `scripts/deploy.sh --seed` uploads `compose.yaml`, starts the
   containers and applies `db/schema.sql` and the demo data. Host, directory and docker
   command are set with `DEPLOY_HOST`, `DEPLOY_DIR`, `DEPLOY_DOCKER`.
3. **n8n.** Open the editor, create the owner account and an API key. Put `N8N_URL` and
   `N8N_API_KEY` into a local `.env`.
4. **Credentials and workflows.** Copy `credentials.example.json` to `credentials.json`,
   fill in the secrets and run `scripts/import.sh --credentials`. Publish the workflows in
   the editor; imported workflows arrive unpublished. Publish the sub-workflows first
   (`Duplicate check`, `Spam check` and the three `Step:` workflows), then `Order processing`,
   then the rest: n8n refuses to publish a workflow before the sub-workflows it calls.
5. **HubSpot.** Run the `HubSpot setup` workflow once, create a "Duplicate" and a "Spam" deal stage and
   put the pipeline and stage ids into `leadgen.products`. Only orders flagged as spam go to
   the "Spam" stage; see the spam check above for the per-site threshold.
6. **Meta.** Put the pixel id (and, for testing, a `test_event_code`) into
   `leadgen.site_providers.settings` of the Meta provider.

Send an order:

```sh
scripts/order.sh            # new customer, unverified address
scripts/order.sh -v         # verified address, processed right away
scripts/order.sh -s         # same customer as the previous request
scripts/order.sh -r         # replay the previous request (same idempotency key)
```

### Synology notes

- The DSM firewall must allow `172.16.0.0/255.240.0.0`, otherwise containers cannot reach
  each other.
- Port 5432 on the host belongs to DSM's own Postgres; the stack publishes its database on
  `127.0.0.1:5433`.
- SSH tunnels (for a database client or the Mailpit UI) need `AllowTcpForwarding yes` in
  `/etc/ssh/sshd_config`.
- Docker requires root; the scripts call `sudo /usr/local/bin/docker`.

## Tests

```sh
scripts/test.sh          # unit: Code nodes from workflows/*.json with canned inputs, offline
scripts/stand.sh up      # start a throwaway stand on localhost with stubbed providers
scripts/stand.sh test    # e2e: the whole pipeline on the stand
scripts/stand.sh down
scripts/test.sh e2e      # the intake part of the e2e suite against the instance from .env
```

The unit tests load the JavaScript of the Code nodes straight from the exported workflows
and replace the neighbouring nodes with canned outputs, such as a HubSpot search response.
They cover validation, duplicate classification and the HubSpot mapping.

The test stand (`compose.test.yaml`) is a fresh n8n with its own Postgres, Mailpit and a
small stub server that plays HubSpot, Meta, TypeSafe and Telegram. `scripts/stand.sh up` applies the
schema and the seed, imports the exports with the provider hosts pointed at the stub and
publishes them, so every run also proves that the repository installs from scratch. The e2e
tests post orders and then check the database, the mailbox and the requests the stub
received: full processing, the verification click, both kinds of duplicates, a provider
failure with its retry schedule and error alert. Scheduler behaviour is tested through its
second trigger, a key-protected webhook that runs one pass and answers when it is done: the
two-hour timeout, a retry, the single alert for an exhausted order and the spacing between
one customer's orders. Needs only Docker, `jq` and Node.

The same two suites run in GitHub Actions on every push.

Not covered: the real provider APIs, whose behaviour the stub only imitates. In particular,
the stub finds a new deal at once, while HubSpot's search index lags behind by seconds: the
tests prove that a customer's orders are spaced out, not that one minute is enough.

## Known limitations

- **The spam check sends personal data to a third party.** Name, address and email go to
  TypeSafe; bank and identity data do not. A production setup needs a data processing
  agreement, or the provider is switched off per site in `site_providers`.
- **The default spam threshold of 0.8 is a guess.** No data backs it yet; the answers stored
  in `provider_records` allow tuning it per site. Test-looking data is rated as spam on
  purpose: "Mustermann" on "Musterstraße" is flagged when the model is sure enough.
- **An invalid spam threshold is ignored silently.** A `spam_threshold` that is not a number
  in [0, 1], a quoted `"0.6"` included, falls back to 0.8 without an error or alert; the
  threshold in force shows only in the deal note.
- **The verification link is a GET that changes state.** Mail scanners that open links can
  verify an address on the customer's behalf.
- **One account per provider type.** A node is bound to one credential, so all sites share
  one HubSpot account, one SMTP server and one Meta token.
- **A deal can land on someone else's contact.** A match by phone, or by an unverified
  email, attaches the deal to the existing contact. The contact itself is not changed, and
  the deal carries the email and phone of the order.
- **Order numbers can have gaps.** Two simultaneous requests with the same new idempotency
  key can consume a sequence value.
- **Two orders claimed at the same instant do not see each other.** The one-at-a-time rule
  is a query condition, not a lock, so two simultaneous requests of one customer can both
  be processed.
- **Customers are told apart by email in the queue.** Orders with different addresses and
  the same phone can be processed at the same time.
- **Execution history stores payloads.** n8n keeps the input and output of every node,
  including personal data, for 14 days. A production setup should disable saving successful
  executions.
- **A failed alert is not retried.** An order is marked as reported before the Telegram
  message is sent.
- **The tunnel publishes every webhook, not only the order intake.** `/webhook/scheduler/run`
  is reachable from the internet too and is guarded only by its `X-Scheduler-Key`.
- **Error alerts are not deduplicated.** An outage of a provider produces one message per
  failed execution.

## License

[MIT](LICENSE)
