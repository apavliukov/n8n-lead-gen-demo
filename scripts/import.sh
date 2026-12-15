#!/bin/sh
# Import the workflows from workflows/ into the n8n instance on the server.
# Usage: scripts/import.sh [--credentials]
#   --credentials  also import credentials.json (copy credentials.example.json and fill in the secrets).
#                  Needed once on a fresh instance: workflows refer to credentials by the ids in that file.
# Imported workflows replace the server versions with the same id and come back unpublished, so
# the script publishes them again through the n8n API (N8N_URL and N8N_API_KEY in .env): until then
# the intake does not take orders. Export first if the server has changes that are not in git.
# The remote docker command must run without a password prompt (the payload goes through stdin).
set -eu

HOST=${DEPLOY_HOST:-nas}
DIR=${DEPLOY_DIR:-/volume1/docker/n8n}
PROJECT=${DEPLOY_PROJECT:-n8n}
DOCKER=${DEPLOY_DOCKER:-sudo /usr/local/bin/docker}

cd "$(dirname "$0")/.."
. ./.env
: "${N8N_URL:?set N8N_URL in .env}" "${N8N_API_KEY:?set N8N_API_KEY in .env}"
files=workflows
steps='n8n import:workflow --separate --input=/tmp/import/workflows'
if [ "${1:-}" = "--credentials" ]; then
    [ -f credentials.json ] || { echo "credentials.json not found" >&2; exit 1; }
    files="$files credentials.json"
    steps="n8n import:credentials --input=/tmp/import/credentials.json && $steps"
fi

# The files travel as a tar stream into the container and are removed right after the import.
# shellcheck disable=SC2086
tar -c $files | ssh "$HOST" "cd '$DIR' && $DOCKER compose -p '$PROJECT' -f compose.yaml exec -T n8n \
    sh -c 'rm -rf /tmp/import && mkdir /tmp/import && tar -x -C /tmp/import && $steps; status=\$?; rm -rf /tmp/import; exit \$status'"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Everything except the manually started setup workflow is published. n8n refuses to publish a
# workflow before the sub-workflows it calls, so those go first, callees before callers (as in stand.sh).
jq -rs 'map(select(.name != "HubSpot setup"))
    | sort_by([
        (any(.nodes[]; .type == "n8n-nodes-base.executeWorkflowTrigger") | not),
        ([.nodes[] | select(.type == "n8n-nodes-base.executeWorkflow")] | length)
      ])
    | .[] | "\(.id) \(.name)"' workflows/*.json > "$tmp/order"
# One refusal must not leave the workflows after it unpublished: try them all, report n8n's reason.
failed=0
while read -r id name; do
    code=$(curl -sS -o "$tmp/body" -w '%{http_code}' -X POST -H "X-N8N-API-KEY: $N8N_API_KEY" \
        "${N8N_URL%/}/api/v1/workflows/$id/activate") || code=000
    if [ "$code" = 200 ]; then
        echo "Published \"$name\""
    else
        echo "Not published \"$name\" (HTTP $code): $(cat "$tmp/body" 2>/dev/null)" >&2
        failed=1
    fi
done < "$tmp/order"
exit $failed
