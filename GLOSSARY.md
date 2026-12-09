# Lead generation

Orders placed on landing pages, checked and handed over to the CRM as deals.

## Language

### Spam check

**Verdict**:
The classifier's rating of an order form: one of `ok`, `suspicious` or `spam`, together with the confidence the classifier gives it.
_Avoid_: Score, rating, result

**Spam threshold**:
The lowest confidence at which a site treats a `spam` verdict as reliable enough to send the deal to review.
_Avoid_: Cutoff, spam score limit

**Flagged**:
An order whose verdict is `spam` with a confidence at or above its site's spam threshold. Only a flagged order's deal waits for a person in the spam stage.
_Avoid_: Marked as spam, spam order (for an unflagged `spam` verdict)
