#!/usr/bin/env bash
# Build the two packages the suite needs on an author: the connector, and a site from
# Adobe's AEM Project Archetype whose template allows the Ceros Flex component.
# Usage: build-packages.sh <output directory>. Needs Maven and Java 17 or later, not AEM.
set -euo pipefail

[ $# -eq 1 ] || { echo "Usage: $0 <output directory>" >&2; exit 2; }
mkdir -p "$1"
OUT="$(cd "$1" && pwd)"
REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -r "$WORK"' EXIT

ARCHETYPE_VERSION=58
SITE_ID=cerose2e
COMPONENT_GROUP='cerosexchangepartnerprogram - Content'
# The policy that the archetype's page-content template gives its inner container.
CONTENT_POLICY=policy_1574695586800

fail() { echo "$1" >&2; exit 1; }

# The same AEM API version as the connector, so both packages target one SDK.
SDK_VERSION="$(sed -n 's:.*<aem.sdk.api>\(.*\)</aem.sdk.api>.*:\1:p' "$REPO/pom.xml")"
[ -n "$SDK_VERSION" ] || fail "No aem.sdk.api version in pom.xml."

mvn -B -ntp -f "$REPO/pom.xml" clean package -DskipTests
cp "$REPO"/all/target/ceros-aem-connector-all-*.zip "$OUT/connector.zip"

cd "$WORK"
mvn -B -ntp org.apache.maven.plugins:maven-archetype-plugin:3.4.1:generate \
  -DarchetypeGroupId=com.adobe.aem \
  -DarchetypeArtifactId=aem-project-archetype \
  -DarchetypeVersion="$ARCHETYPE_VERSION" \
  -DaemVersion=cloud \
  -DsdkVersion="$SDK_VERSION" \
  -DappTitle="Ceros E2E" \
  -DappId="$SITE_ID" \
  -DgroupId="com.$SITE_ID" \
  -DfrontendModule=none \
  -DincludeDispatcherConfig=n

POLICIES="$SITE_ID/ui.content/src/main/content/jcr_root/conf/$SITE_ID/settings/wcm/policies/.content.xml"
CONTENT_POLICY="$CONTENT_POLICY" COMPONENT_GROUP="$COMPONENT_GROUP" perl -0pi -e '
  s/(<$ENV{CONTENT_POLICY}\b[^>]*?\bcomponents="\[)/$1group:$ENV{COMPONENT_GROUP},/' "$POLICIES"
grep -q "group:$COMPONENT_GROUP" "$POLICIES" ||
  fail "The archetype's content policy moved, so the template does not allow Ceros Flex."

mvn -B -ntp -f "$SITE_ID/pom.xml" package -DskipTests -pl all -am
cp "$SITE_ID"/all/target/"$SITE_ID".all-*.zip "$OUT/site.zip"

echo "Built $OUT/connector.zip and $OUT/site.zip"
