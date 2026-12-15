#!/bin/sh
# Clean screen before a demo: removes the n8n execution history and the Mailpit inbox, and with
# --hubspot archives every deal the pipeline created (deals with an order_number; HubSpot keeps
# archived deals restorable for 90 days). Orders in leadgen.* stay: duplicate detection relies on
# them, and the landing presets use fresh emails and phones, so old orders never collide.
# Usage: demo/reset.sh [--hubspot] [--dry-run]
#   --hubspot  also archive the pipeline's deals in HubSpot (needs HUBSPOT_TOKEN in .env)
#   --dry-run  count what would be removed, change nothing
set -eu

cd "$(dirname "$0")/.."
. ./.env
: "${N8N_URL:?set N8N_URL in .env}" "${N8N_API_KEY:?set N8N_API_KEY in .env}"
HOST=${DEPLOY_HOST:-nas}

hubspot= dry=
for arg in "$@"; do
    case $arg in
        --hubspot) hubspot=1 ;;
        --dry-run) dry=1 ;;
        *) echo "usage: demo/reset.sh [--hubspot] [--dry-run]" >&2; exit 2 ;;
    esac
done

n8n() { curl -fsS -H "X-N8N-API-KEY: $N8N_API_KEY" "$@"; }

# n8n: collect every execution id first, then delete, so paging is not disturbed by the deletes.
ids= cursor=
while :; do
    page=$(n8n "${N8N_URL%/}/api/v1/executions?limit=250${cursor:+&cursor=$cursor}")
    ids="$ids $(printf '%s' "$page" | jq -r '.data[].id')"
    cursor=$(printf '%s' "$page" | jq -r '.nextCursor // empty')
    [ -n "$cursor" ] || break
done
count=$(echo $ids | wc -w)
if [ -n "$dry" ]; then
    echo "n8n: $count executions would be deleted"
else
    for id in $ids; do n8n -o /dev/null -X DELETE "${N8N_URL%/}/api/v1/executions/$id"; done
    echo "n8n: deleted $count executions"
fi

# Mailpit listens only on the server's loopback, so the call goes over ssh.
mails=$(ssh "$HOST" 'curl -fsS http://127.0.0.1:8025/api/v1/messages?limit=1' 2>/dev/null | jq -r .total)
if [ -n "$dry" ]; then
    echo "Mailpit: $mails messages would be deleted"
else
    ssh "$HOST" 'curl -fsS -o /dev/null -X DELETE http://127.0.0.1:8025/api/v1/messages' 2>/dev/null
    echo "Mailpit: deleted $mails messages"
fi

[ -n "$hubspot" ] || exit 0
: "${HUBSPOT_TOKEN:?set HUBSPOT_TOKEN in .env}"
hs() { curl -fsS -H "Authorization: Bearer $HUBSPOT_TOKEN" -H 'Content-Type: application/json' "$@"; }

# Only deals the pipeline created carry order_number. Collect all pages first: archived deals
# leave the search index with a delay, so searching again after each batch could repeat them.
deals= after=
while :; do
    page=$(hs -X POST https://api.hubapi.com/crm/v3/objects/deals/search -d "$(jq -n --arg after "$after" '{
        filterGroups: [{ filters: [{ propertyName: "order_number", operator: "HAS_PROPERTY" }] }],
        properties: ["order_number"], limit: 100
    } + (if $after == "" then {} else { after: $after } end)')")
    deals="$deals $(printf '%s' "$page" | jq -r '.results[].id')"
    after=$(printf '%s' "$page" | jq -r '.paging.next.after // empty')
    [ -n "$after" ] || break
done
count=$(echo $deals | wc -w)
if [ -n "$dry" ]; then
    echo "HubSpot: $count deals would be archived"
    exit 0
fi
# The batch endpoint takes at most 100 ids per call.
echo $deals | tr ' ' '\n' | sed '/^$/d' | split -l 100 --filter='jq -Rn "{inputs: [inputs | {id: .}]}" |
    curl -fsS -o /dev/null -H "Authorization: Bearer $HUBSPOT_TOKEN" -H "Content-Type: application/json" \
        -X POST https://api.hubapi.com/crm/v3/objects/deals/batch/archive -d @-'
echo "HubSpot: archived $count deals"
