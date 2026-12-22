#!/usr/bin/env bash
# Start a new local AEM author from the SDK and install the packages from build-packages.sh.
# Usage: provision-aem.sh <aem-sdk-*.zip or quickstart jar> <packages directory> <AEM directory>
# Needs Java 21. The author keeps running; its process id is in <AEM directory>/aem.pid.
set -euo pipefail

[ $# -eq 3 ] || { echo "Usage: $0 <sdk zip or jar> <packages directory> <AEM directory>" >&2; exit 2; }
SDK="$1"
PACKAGES="$2"
mkdir -p "$3"
AEM_HOME="$(cd "$3" && pwd)"

PORT="${AEM_PORT:-4502}"
BASE_URL="http://localhost:$PORT"
AUTH=admin:admin
START_TIMEOUT="${AEM_START_TIMEOUT:-900}"
INSTALL_TIMEOUT="${AEM_INSTALL_TIMEOUT:-420}"
POLL="${AEM_POLL_SECONDS:-5}"
LOG="$AEM_HOME/quickstart.log"

fail() {
  echo "$1" >&2
  tail -n 40 "$LOG" >&2 2>/dev/null || true
  exit 1
}

for package in connector site; do
  [ -f "$PACKAGES/$package.zip" ] || fail "$PACKAGES/$package.zip is missing. Run build-packages.sh."
done
[ ! -d "$AEM_HOME/crx-quickstart" ] || fail "$AEM_HOME already holds an AEM instance."

# The quickstart reads its run mode and port from the name of the jar.
JAR="aem-author-p$PORT.jar"
case "$SDK" in
  *.zip)
    entry="$(unzip -Z1 "$SDK" | grep -E '(^|/)aem-sdk-quickstart-[^/]*\.jar$' | head -n 1)" ||
      fail "There is no quickstart jar in $SDK."
    unzip -p "$SDK" "$entry" > "$AEM_HOME/$JAR"
    ;;
  *) cp "$SDK" "$AEM_HOME/$JAR" ;;
esac

# A first start asks for the admin password, unless it is given one like this.
echo 'admin.password=admin' > "$AEM_HOME/admin.properties"
cd "$AEM_HOME"
# -nofork keeps this heap size and process id. The login is a default one, so listen on this
# machine only.
nohup java -Xmx"${AEM_HEAP:-4g}" -Djava.awt.headless=true \
  -Dadmin.password.file="$AEM_HOME/admin.properties" \
  -jar "$JAR" -nofork -nointeractive -nobrowser \
  -Dorg.apache.felix.http.host=127.0.0.1 > "$LOG" 2>&1 < /dev/null &
echo $! > aem.pid
cd - > /dev/null

status() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 -u "$AUTH" "$BASE_URL$1" || true; }

# The console's summary is [total, active, fragment, resolved, installed].
bundles_ready() {
  curl -sf --max-time 10 -u "$AUTH" "$BASE_URL/system/console/bundles.json" 2>/dev/null |
    grep -Eq '"s":\[[1-9][0-9]*,[0-9]+,[0-9]+,0,0\]'
}

author_ready() { [ "$(status /libs/granite/core/content/login.html)" = 200 ] && bundles_ready; }

packages_ready() {
  local path
  for path in /apps/connectors/ceros/components/cerosflex.json \
    /bin/ceros/flex-api/config.json \
    "$E2E_AEM_SITE_ROOT.json" "$E2E_AEM_PAGE_TEMPLATE.json"; do
    [ "$(status "$path")" = 200 ] || return 1
  done
  bundles_ready
}

# Bundles restart while AEM installs, so one good answer is not enough.
wait_for() {
  local what="$1" check="$2" deadline=$((SECONDS + $3)) good=0
  while [ "$good" -lt 3 ]; do
    [ "$SECONDS" -lt "$deadline" ] || fail "$what was not ready after $3 seconds."
    kill -0 "$(cat "$AEM_HOME/aem.pid")" 2>/dev/null || fail "The AEM process stopped."
    if "$check"; then good=$((good + 1)); else good=0; fi
    sleep "$POLL"
  done
  echo "$what is ready after $SECONDS seconds"
}

install_package() {
  local response
  response="$(curl -s --max-time 300 -u "$AUTH" -F "file=@$PACKAGES/$1.zip" -F force=true \
    -F install=true "$BASE_URL/crx/packmgr/service.jsp")" || fail "The upload of $1.zip failed."
  grep -q 'status code="200"' <<< "$response" || fail "AEM refused $1.zip: ${response:0:500}"
  echo "Installed $1.zip"
}

E2E_AEM_SITE_ROOT="${E2E_AEM_SITE_ROOT:-/content/cerose2e/us/en}"
E2E_AEM_PAGE_TEMPLATE="${E2E_AEM_PAGE_TEMPLATE:-/conf/cerose2e/settings/wcm/templates/page-content}"

wait_for "The author" author_ready "$START_TIMEOUT"
install_package connector
install_package site
wait_for "The connector and the site" packages_ready "$INSTALL_TIMEOUT"
