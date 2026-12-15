#!/bin/sh
# Checks that everything a live demo touches is up, and prints one line per check. Prints no
# secrets. With --canary it also sends one real order through the whole pipeline (TypeSafe,
# HubSpot, mail, Meta): run it before demo/reset.sh, which then removes the canary's traces.
# Usage: demo/preflight.sh [--canary]
set -u

cd "$(dirname "$0")/.."
. ./.env
HOST=${DEPLOY_HOST:-nas}
failed=0
ok() { printf '  ok    %s\n' "$1"; }
bad() { printf '  FAIL  %s\n' "$1"; failed=1; }
n8n() { curl -fsS -H "X-N8N-API-KEY: $N8N_API_KEY" "${N8N_URL%/}/api/v1/$1"; }
sql() { scripts/sql.sh "$1" < /dev/null 2>/dev/null | sed -n 3p | sed 's/^ *//; s/ *$//'; }

echo "n8n"
if n8n 'workflows?limit=1' > /dev/null 2>&1; then ok "API answers at N8N_URL"; else bad "API does not answer at N8N_URL"; fi
# Published, and the same nodes as in git: an outdated server version is what broke the spam stage once.
for file in workflows/*.json; do
    name=$(jq -r .name "$file")
    [ "$name" = "HubSpot setup" ] && continue
    remote=$(n8n "workflows/$(jq -r .id "$file")" 2>/dev/null) || { bad "$name: not found on the server"; continue; }
    [ "$(printf '%s' "$remote" | jq -r .active)" = true ] || { bad "$name: not published (scripts/import.sh publishes)"; continue; }
    nodes='[.nodes[] | {name, parameters}] | sort_by(.name)'
    if [ "$(printf '%s' "$remote" | jq -S "$nodes")" = "$(jq -S "$nodes" "$file")" ]; then
        ok "$name: published, matches git"
    else
        bad "$name: differs from git (scripts/import.sh)"
    fi
done

echo "public endpoints"
public=$(ssh "$HOST" "grep -E '^N8N_PUBLIC_URL=' '${DEPLOY_DIR:-/volume1/docker/n8n}/.env'" 2>/dev/null | cut -d= -f2-)
# An empty order is refused by validation: 422 proves the tunnel reaches the intake.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "${public%/}/webhook/orders")
if [ "$code" = 422 ]; then ok "intake through the tunnel answers 422 to an empty order"; else bad "intake through the tunnel answers $code (expected 422)"; fi
verified=$(sql "SELECT email_verified_url FROM leadgen.sites WHERE id = 1")
landing=$(printf '%s' "$verified" | cut -d/ -f1-3)
code=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$landing/")
case $code in
    302*cloudflareaccess.com*) ok "landing $landing is up behind Cloudflare Access" ;;
    *) bad "landing $landing answers $code" ;;
esac
case $verified in
    */verified) ok "verification link redirects to $verified" ;;
    *) bad "verification link redirects to $verified, not the landing page" ;;
esac

echo "server"
mails=$(ssh "$HOST" 'curl -fsS http://127.0.0.1:8025/api/v1/info' 2>/dev/null | jq -r .Messages)
if [ -n "$mails" ]; then ok "Mailpit runs ($mails messages)"; else bad "Mailpit does not answer"; fi
threshold=$(sql "SELECT coalesce(sp.settings->>'spam_threshold', 'default') FROM leadgen.site_providers sp JOIN leadgen.providers p ON p.id = sp.provider_id WHERE sp.site_id = 1 AND p.type = 'typesafe'")
case $threshold in
    default|0.8) ok "spam threshold is 0.8, as the presets were measured with" ;;
    '') bad "TypeSafe is not enabled for the demo site" ;;
    *) bad "spam threshold is $threshold; the presets were measured at 0.8" ;;
esac

if [ "${1:-}" = "--canary" ]; then
    echo "canary order (ok preset)"
    rnd=$(od -An -N2 -tu2 /dev/urandom | tr -d ' ')
    id=$(scripts/order.sh -v first_name=Anna last_name=Schmidt email="anna.schmidt$rnd@web.de" street="Schönhauser Allee" \
        house_number=45 postal_code=10437 city=Berlin 2>/dev/null | jq -r '.order_id // empty')
    if [ -z "$id" ]; then
        bad "the intake did not accept the order"
    else
        tries=0
        until [ "$(sql "SELECT completed_at IS NOT NULL FROM leadgen.orders WHERE id = $id")" = t ] || [ $tries -ge 30 ]; do
            sleep 3; tries=$((tries + 1))
        done
        steps=$(sql "SELECT string_agg(type, ' ' ORDER BY type) FROM leadgen.provider_records WHERE order_id = $id")
        verdict=$(sql "SELECT (response->>'choice') || ' ' || (response->>'confidence') FROM leadgen.provider_records WHERE order_id = $id AND type = 'spam_check'")
        if [ "$steps" = "email_order_received hubspot_contact hubspot_deal meta_purchase spam_check" ]; then
            ok "order $id completed: TypeSafe, HubSpot, mail and Meta all answered"
        else
            bad "order $id: steps done so far: ${steps:-none}"
        fi
        case $verdict in
            ok*) ok "verdict $verdict" ;;
            *) bad "verdict ${verdict:-none} (expected ok)" ;;
        esac
    fi
fi

[ $failed = 0 ] && echo "ready" || echo "NOT READY"
exit $failed
