# Live demo runbook

A 3–5 minute walk through the pipeline on the production stack: a real classifier (TypeSafe
Jev), real HubSpot, mail caught by Mailpit, Meta test events. Everything is driven from the
hosted landing page, so the audience sees the form and the automation, not a terminal.

## The flow in five lines

1. The landing page posts the form to `Order intake`. A bot (honeypot) or a broken field gets 422; a valid order is stored once per idempotency key and answered at once.
2. A new email address gets a verification link and waits up to 2 hours; a verified one goes straight on.
3. `Order processing` stops a bad duplicate (a HubSpot deal younger than 30 days) before anything is sent.
4. `Spam check` asks the classifier for `ok`, `suspicious` or `spam`. Only `spam` at or above the site's threshold (0.8) is flagged; a failed check is noted and alerted.
5. The deal is created in the normal stage, or in the Spam stage when the order is flagged, with the verdict noted; then the confirmation email and the Meta event follow.

## Before the call

Run in this order:

```sh
demo/preflight.sh --canary   # every check plus one real order through the whole pipeline
demo/reset.sh --hubspot      # clean screen: n8n executions, Mailpit, the pipeline's HubSpot deals
```

`preflight.sh` prints `ready` or names what is broken. Run it with `--canary` before the reset,
because the reset also removes the canary order's traces. The reset leaves `leadgen.*` alone: the
presets use fresh emails and phones, so earlier orders are never taken for duplicates. Archived
HubSpot deals can be restored from the recycle bin for 90 days.

Open these tabs:

| Tab | Address | Note |
|---|---|---|
| Landing | `https://leadgen-demo.pavliukov.com/?case=ok` | log in through Cloudflare Access beforehand (the session lasts 24 h) |
| Mailpit | `http://localhost:8025` after `ssh -N -L 8025:127.0.0.1:8025 nas` | the verification and order emails |
| n8n | editor → Executions | the run of every workflow, node by node |
| HubSpot | Deals → board view of the sales pipeline | normal stage, "Spam" stage, "Duplicate" stage |

## Main part (about 3 minutes)

1. **A real order.** Landing `?case=ok` → Place order. *The page answers at once; the work
   happens after.* Mailpit: the verification email → click the link → "Your email is confirmed".
2. **What happened.** n8n Executions: `Order intake`, then `Email verification`, then
   `Order processing` with its sub-workflows. Open `Spam check`: the classifier's answer with
   its probabilities. HubSpot: a new deal in the normal stage, the note
   `Spam check: ok (confidence 0.8x–0.9x)`. Mailpit: the order confirmation.
3. **Junk.** Landing `?case=spam` → Place order → confirm the email. HubSpot: the deal is in the
   **Spam** stage with `spam (confidence 0.9x, flagged at threshold 0.8)`. *Nothing is deleted:
   the AI flags, a person decides. The data is a customer's, so the decision stays with a human.*

Each order takes 10–20 seconds from the click to the deal.

## On request

| Ask | How | What it shows |
|---|---|---|
| "And if the AI is not sure?" | `?case=borderline`, a real name and address with a throwaway email | `spam (confidence 0.2–0.4, below threshold 0.8)` in the **normal** stage: an unsure verdict does not bother the manager, but it leaves a trace |
| "Can the threshold be changed?" | `scripts/sql.sh "UPDATE leadgen.site_providers SET settings = settings \|\| '{\"spam_threshold\": 0.98}' WHERE provider_id = 4"`, then `?case=spam` | the same junk now stays in the normal stage, `below threshold 0.98`. It is a per-site setting, not code. Undo: `... SET settings = settings - 'spam_threshold' ...` |
| "What about bots?" | `?case=bot` (the `ok` data plus the hidden honeypot field) | the form shows `HTTP 422`; `Order intake` refused it before anything was stored |
| "What if the customer orders twice?" | `scripts/order.sh -v`, wait 10 s, `scripts/order.sh -s -v` | the second answer has `is_duplicate: true`: HubSpot already has the deal |
| "And a double click?" | `scripts/order.sh -v`, then `scripts/order.sh -r` | the same `order_id` twice: the idempotency key makes a repeat the same order |
| "What if the AI is down?" | tell, don't trigger | the order goes on without a verdict, the deal notes `Spam check: unavailable`, Telegram gets an alert (`tests/e2e/pipeline.test.mjs`, the `jev-down` case) |

## The presets

`?case=` fills the form with data whose verdict was measured on the real classifier at the
default threshold 0.8. Email and phone get random digits on each page load.

| `?case=` | Data | Measured | Result |
|---|---|---|---|
| `ok` | Anna Schmidt, anna.schmidt…@web.de, Schönhauser Allee 45, 10437 Berlin | ok 0.83–0.92, 5 runs | normal stage |
| `spam` | asdf qwerty, asdf…@asdf.com, asdfgh 1, 12345 Teststadt | spam 0.94–0.96, 4 runs | Spam stage |
| `borderline` | Julia Hoffmann, qx7k…@mailinator.com, Leopoldstraße 88, 80802 München | spam 0.19–0.37, 7 runs | normal stage, noted below threshold |
| `bot` | `ok` plus the honeypot | — | 422 at intake |

Avoid improvising with Mustermann / Musterstraße: it scored spam 0.79, right at the threshold.
The model has not chosen `suspicious` in any run so far. Fake-looking data comes back as `spam`
with a low confidence, which the threshold keeps on the normal path. A real name with an
`@test.com` address once came back `ok 0.09`, so `borderline` uses mailinator instead.

## On screen

- No secrets appear in the tabs above. n8n masks credentials, and the API key and tokens live
  in `.env` and the n8n credential store. Do not open n8n → Credentials or `cat .env`.
- Both scripts print no secrets. `preflight.sh` shows hostnames and order numbers.
- Execution data in n8n holds the form fields. The presets are fake people, but executions of
  earlier real tests stay visible until `reset.sh` removes them.

## If the live run fails

Screenshots to take after a successful rehearsal:

1. Landing with `?case=ok` filled in, and the thank-you screen
2. Mailpit: the verification email; then the "Your email is confirmed" page
3. n8n: the `Order processing` execution, all green, with the `Spam check` output open
4. HubSpot: the `ok` deal with its note
5. HubSpot: the board with the `spam` deal in the Spam stage, and its note
6. HubSpot: the `borderline` deal in the normal stage with `below threshold 0.8`
7. Landing with `?case=bot`: the 422 error
8. GitHub Actions: the green `unit` and `e2e` checks of the last run on `main`
