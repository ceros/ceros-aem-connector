#!/usr/bin/env bash
# Check a local author is ready for the suite, and point the experience picker at the
# Ceros env in .env. Provisioning the instance itself is out of scope: see README.md.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.."; pwd)"
ENV_FILE="$DIR/.env"

fail() { printf '\033[0;31m%s\033[0m\n' "$1" >&2; exit 1; }
pass() { printf '\033[0;32m%s\033[0m\n' "$1"; }

if [ ! -f "$ENV_FILE" ]; then
  cp "$DIR/.env.example" "$ENV_FILE"
  pass "Wrote .env from .env.example"
fi
# Read like dotenv: real environment variables win, surrounding quotes are dropped, and
# a last line without a newline still counts.
while IFS='=' read -r key value || [ -n "$key" ]; do
  [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
  [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]] && value="${BASH_REMATCH[1]}"
  [ -z "${!key:-}" ] && export "$key=$value"
done < "$ENV_FILE"

BASE_URL="${BASE_URL:-http://localhost:4502}"
AUTH="${E2E_AEM_USER:-admin}:${E2E_AEM_PASSWORD:-admin}"
CEROS_ENV="${E2E_CEROS_ENV:-latest}"

status() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 -u "$AUTH" "$BASE_URL$1"; }

[ "$(status /libs/granite/core/content/login.html)" = "200" ] ||
  fail "AEM author is not serving at $BASE_URL. Start it first."
pass "AEM author is up at $BASE_URL"

[ "$(status /apps/connectors/ceros/components/cerosflex.json)" = "200" ] ||
  fail "Ceros Flex component not found. Deploy the connector first."
pass "Ceros Flex component is deployed"

[ -n "${E2E_AEM_SITE_ROOT:-}" ] && [ -n "${E2E_AEM_PAGE_TEMPLATE:-}" ] ||
  fail "Set E2E_AEM_SITE_ROOT and E2E_AEM_PAGE_TEMPLATE in .env."
[ "$(status "$E2E_AEM_SITE_ROOT.json")" = "200" ] || fail "Site not found at $E2E_AEM_SITE_ROOT."
[ "$(status "$E2E_AEM_PAGE_TEMPLATE.json")" = "200" ] ||
  fail "Template not found at $E2E_AEM_PAGE_TEMPLATE."
pass "Site and template are present"

if [ -z "${E2E_CEROS_API_KEY:-}" ]; then
  printf 'E2E_CEROS_API_KEY is not set: the experience picker spec will skip.\n'
else
  # The picker reads its key and hosts from this OSGi config. Written through the Felix
  # console, which a local author has and AEM as a Cloud Service does not.
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -u "$AUTH" -X POST \
    "$BASE_URL/system/console/configMgr/com.ceros.services.impl.CerosAuthenticatedApiServiceImpl" \
    --data-urlencode apply=true \
    --data-urlencode propertylist=flexApiKey,flexApiBaseUrl,flexViewBaseUrl \
    --data-urlencode "flexApiKey=$E2E_CEROS_API_KEY" \
    --data-urlencode "flexApiBaseUrl=https://api-$CEROS_ENV.dev.flex.cerosdev.com" \
    --data-urlencode "flexViewBaseUrl=https://$CEROS_ENV.cerosdev.site")
  [[ "$code" =~ ^(200|302)$ ]] || fail "Could not write the picker config (HTTP $code)."
  pass "Experience picker points at $CEROS_ENV"
fi

printf '\nReady. Run the suite with: npm test\n'
