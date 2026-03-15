#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_URL="${BACKEND_URL:-https://live-agent-backend-44dyqtldla-ew.a.run.app}"
QUERY="${QUERY:-Apple MacBook Air M4 13-inch 16GB 256GB Silver}"
PRICE="${PRICE:-1149}"
COOKIE_HEADER="${SESSION_COOKIE_HEADER:-}"
TMP_DIR="$(mktemp -d)"
PHOTO_ARGS=("$@")

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

require_cookie() {
  if [[ -n "$COOKIE_HEADER" ]]; then
    return 0
  fi

  if [[ -n "${SESSION_ID:-}" ]]; then
    COOKIE_HEADER="$(node "$ROOT_DIR/scripts/sign-session-cookie.js" "$SESSION_ID" --header)"
    return 0
  fi

  printf 'Set SESSION_ID or SESSION_COOKIE_HEADER before running this smoke test.\n' >&2
  exit 1
}

json_field() {
  local file_path="$1"
  local expression="$2"
  node - "$file_path" "$expression" <<'EOF'
const fs = require("fs");
const [filePath, expression] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(filePath, "utf8"));
const result = expression
  .split(".")
  .filter(Boolean)
  .reduce((value, key) => (value == null ? undefined : value[key]), payload);
if (result === undefined) {
  process.exit(1);
}
if (typeof result === "string") {
  process.stdout.write(result);
} else {
  process.stdout.write(JSON.stringify(result));
}
EOF
}

assert_not_error_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
EOF
}

assert_connected_oauth_status() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (!payload?.tokenStatus?.connected) {
  process.stderr.write("OAuth status is not connected for this session.\n");
  process.exit(1);
}
EOF
}

assert_onboarding_complete_or_present() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (payload?.connected !== true) {
  process.stderr.write("Onboarding status did not return connected=true.\n");
  process.exit(1);
}
EOF
}

generate_item_specifics() {
  local required_file="$1"
  node - "$required_file" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const required = Array.isArray(payload.requiredAspects)
  ? payload.requiredAspects.map((aspect) => aspect.name || aspect.localizedAspectName || aspect).filter(Boolean)
  : [];
const canned = {
  Brand: "Apple",
  Model: "MacBook Air",
  "Screen Size": "13 in",
  Processor: "Apple M4",
  RAM: "16 GB",
  "RAM Size": "16 GB",
  SSD: "256 GB",
  "Storage Capacity": "256 GB",
  "Hard Drive Capacity": "256 GB",
  Color: "Silver",
  Release: "2025",
  "Release Year": "2025",
  Series: "MacBook Air",
  GPU: "Integrated",
  "Processor Speed": "Not Applicable",
  "Features": "Backlit Keyboard, Bluetooth, Wi-Fi",
};
const specifics = {
  Brand: "Apple",
  Model: "MacBook Air",
  Processor: "Apple M4",
  "Storage Capacity": "256 GB",
  "RAM Size": "16 GB",
  "Screen Size": "13 in",
  Color: "Silver",
  "Release Year": "2025",
};
for (const aspectName of required) {
  if (!specifics[aspectName]) {
    specifics[aspectName] = canned[aspectName] || "Provided during operator smoke test";
  }
}
process.stdout.write(JSON.stringify(specifics));
EOF
}

build_draft_payload() {
  local category_id="$1"
  local photo_urls_json="$2"
  local specifics_json="$3"
  node - "$category_id" "$photo_urls_json" "$specifics_json" "$QUERY" "$PRICE" <<'EOF'
const [categoryId, photoUrlsJson, specificsJson, query, price] = process.argv.slice(2);
const photos = JSON.parse(photoUrlsJson);
const itemSpecifics = JSON.parse(specificsJson);
const draft = {
  itemType: "laptop",
  title: query,
  condition: "used_excellent",
  price: Number(price),
  quantity: 1,
  categoryId,
  itemSpecifics,
  photos,
  description: [
    "Apple MacBook Air M4 demo listing created during backend smoke testing.",
    "Includes laptop and charger.",
    "Condition: lightly used, clean display, tested and fully functional."
  ].join("\n\n"),
  shipping: {},
  status: "draft",
};
process.stdout.write(JSON.stringify({ draft, patch: draft }));
EOF
}

require_cookie

printf '\n[1/8] GET /api/oauth/ebay/status\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/oauth/ebay/status" | tee "$TMP_DIR/oauth-status.json"
assert_connected_oauth_status "$TMP_DIR/oauth-status.json"

printf '\n\n[2/8] GET /api/onboarding/status\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/onboarding/status" | tee "$TMP_DIR/onboarding-status.json"
assert_onboarding_complete_or_present "$TMP_DIR/onboarding-status.json"

printf '\n\n[3/8] GET /api/tools/ebay/connectivity\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/tools/ebay/connectivity" | tee "$TMP_DIR/connectivity.json"
assert_not_error_response "$TMP_DIR/connectivity.json"

printf '\n\n[4/8] POST /api/tools/suggest-ebay-category\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"query\":$(node -p 'JSON.stringify(process.argv[1])' "$QUERY")}" \
  "$BACKEND_URL/api/tools/suggest-ebay-category" | tee "$TMP_DIR/category.json"
assert_not_error_response "$TMP_DIR/category.json"

CATEGORY_ID="$(json_field "$TMP_DIR/category.json" 'bestSuggestion.categoryId')"

printf '\n\n[5/8] POST /api/tools/get-required-item-specifics\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"categoryId\":$(node -p 'JSON.stringify(process.argv[1])' "$CATEGORY_ID")}" \
  "$BACKEND_URL/api/tools/get-required-item-specifics" | tee "$TMP_DIR/item-specifics.json"
assert_not_error_response "$TMP_DIR/item-specifics.json"

PHOTO_URLS_JSON='[]'
if [[ ${#PHOTO_ARGS[@]} -gt 0 ]]; then
  printf '\n\n[6/8] POST /api/media/listing-photos\n'
  CURL_PHOTO_ARGS=()
  for photo_path in "${PHOTO_ARGS[@]}"; do
    CURL_PHOTO_ARGS+=(-F "photos=@${photo_path}")
  done

  curl -sS \
    -H "$COOKIE_HEADER" \
    "${CURL_PHOTO_ARGS[@]}" \
    "$BACKEND_URL/api/media/listing-photos" | tee "$TMP_DIR/upload.json"
  assert_not_error_response "$TMP_DIR/upload.json"

  PHOTO_URLS_JSON="$(node - "$TMP_DIR/upload.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const urls = Array.isArray(payload.assets) ? payload.assets.map((asset) => asset.url).filter(Boolean) : [];
process.stdout.write(JSON.stringify(urls));
EOF
)"
else
  printf '\n\n[6/8] POST /api/media/listing-photos skipped (no photo paths passed)\n'
fi

SPECIFICS_JSON="$(generate_item_specifics "$TMP_DIR/item-specifics.json")"
DRAFT_PAYLOAD="$(build_draft_payload "$CATEGORY_ID" "$PHOTO_URLS_JSON" "$SPECIFICS_JSON")"

printf '\n\n[7/8] POST /api/tools/update-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "$DRAFT_PAYLOAD" \
  "$BACKEND_URL/api/tools/update-listing-draft" | tee "$TMP_DIR/draft.json"
assert_not_error_response "$TMP_DIR/draft.json"

printf '\n\n[8/8] POST /api/tools/validate-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "$(node - "$TMP_DIR/draft.json" "$TMP_DIR/item-specifics.json" <<'EOF'
const fs = require("fs");
const draftPayload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const specificsPayload = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const requiredAspects = Array.isArray(specificsPayload.requiredAspects)
  ? specificsPayload.requiredAspects.map((aspect) => aspect.name || aspect.localizedAspectName || aspect).filter(Boolean)
  : [];
process.stdout.write(JSON.stringify({
  draft: draftPayload.draft,
  requiredAspects
}));
EOF
)" \
  "$BACKEND_URL/api/tools/validate-listing-draft" | tee "$TMP_DIR/validate.json"
assert_not_error_response "$TMP_DIR/validate.json"

printf '\n\nSmoke test completed. Publish step intentionally not called.\n'
