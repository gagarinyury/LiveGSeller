#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_URL="${BACKEND_URL:-https://live-agent-backend-44dyqtldla-ew.a.run.app}"
QUERY="${QUERY:-Apple MacBook Air M4 13-inch 16GB 256GB Silver}"
PRICE="${PRICE:-1149}"
COOKIE_HEADER="${SESSION_COOKIE_HEADER:-}"
PUBLISH="${PUBLISH:-false}"
DESTRUCTIVE="${DESTRUCTIVE:-false}"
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

assert_onboarding_defaults_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (payload.defaults !== null && typeof payload.defaults !== "object") {
  process.stderr.write("Onboarding defaults response did not contain a valid defaults object or null.\n");
  process.exit(1);
}
EOF
}

assert_onboarding_defaults_present() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (!payload?.defaults || typeof payload.defaults !== "object") {
  process.stderr.write("Onboarding defaults are missing for this session.\n");
  process.exit(1);
}
EOF
}

assert_market_price_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!Array.isArray(payload.comparables)) {
  process.stderr.write("Market price response did not contain a comparables array.\n");
  process.exit(1);
}
EOF
}

assert_listings_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!Array.isArray(payload.items)) {
  process.stderr.write("Listings response did not contain an items array.\n");
  process.exit(1);
}
EOF
}

assert_drafts_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!Array.isArray(payload.items)) {
  process.stderr.write("Drafts response did not contain an items array.\n");
  process.exit(1);
}
EOF
}

assert_media_assets_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!Array.isArray(payload.items)) {
  process.stderr.write("Media assets response did not contain an items array.\n");
  process.exit(1);
}
EOF
}

assert_listing_details_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!payload.offerId) {
  process.stderr.write("Listing details response did not contain offerId.\n");
  process.exit(1);
}
EOF
}

assert_published_listing_present() {
  local file_path="$1"
  local offer_id="$2"
  local listing_id="$3"
  node - "$file_path" "$offer_id" "$listing_id" <<'EOF'
const fs = require("fs");
const [filePath, expectedOfferId, expectedListingId] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(filePath, "utf8"));
const items = Array.isArray(payload.items) ? payload.items : [];
const found = items.find((item) => item.offerId === expectedOfferId || item.listingId === expectedListingId);
if (!found) {
  process.stderr.write("Published listing was not found in get-user-listings response.\n");
  process.exit(1);
}
EOF
}

assert_uploaded_assets_response() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (payload && payload.ok === false) {
  process.stderr.write(`${payload.code || "ERROR"}: ${payload.message || "Unexpected error"}\n`);
  process.exit(1);
}
if (!Array.isArray(payload.assets) || payload.assets.length === 0) {
  process.stderr.write("Upload response did not contain any assets.\n");
  process.exit(1);
}
EOF
}

assert_media_fetch_headers() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const text = fs.readFileSync(process.argv[2], "utf8");
const normalized = text.toLowerCase();
if (!/http\/[0-9.]+\s+200\b/.test(normalized)) {
  process.stderr.write("Media fetch did not return HTTP 200.\n");
  process.exit(1);
}
if (!normalized.includes("content-type: image/")) {
  process.stderr.write("Media fetch did not return an image content-type.\n");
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
  Marque: "Apple",
  Model: "MacBook Air",
  "Modèle": "MacBook Air",
  "Screen Size": "13 in",
  "Taille d'écran": "13 in",
  Processor: "Apple M4",
  Processeur: "Apple M4",
  RAM: "16 GB",
  "RAM Size": "16 GB",
  "Taille de la RAM": "16 Go",
  SSD: "256 GB",
  "Storage Capacity": "256 GB",
  "Capacité du SSD": "256 Go",
  "Hard Drive Capacity": "256 GB",
  Color: "Silver",
  Couleur: "Argent",
  Release: "2025",
  "Release Year": "2025",
  "Année de sortie": "2025",
  Series: "MacBook Air",
  GPU: "Integrated",
  "Processor Speed": "Not Applicable",
  "Features": "Backlit Keyboard, Bluetooth, Wi-Fi",
};
const specifics = {
  Brand: "Apple",
  Marque: "Apple",
  Model: "MacBook Air",
  "Modèle": "MacBook Air",
  Processor: "Apple M4",
  Processeur: "Apple M4",
  "Storage Capacity": "256 GB",
  "Capacité du SSD": "256 Go",
  "RAM Size": "16 GB",
  "Taille de la RAM": "16 Go",
  "Screen Size": "13 in",
  "Taille d'écran": "13 in",
  Color: "Silver",
  Couleur: "Argent",
  "Release Year": "2025",
  "Année de sortie": "2025",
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

printf '\n[1/20] GET /api/oauth/ebay/status\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/oauth/ebay/status" | tee "$TMP_DIR/oauth-status.json"
assert_connected_oauth_status "$TMP_DIR/oauth-status.json"

printf '\n\n[2/20] GET /api/onboarding/status\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/onboarding/status" | tee "$TMP_DIR/onboarding-status.json"
assert_onboarding_complete_or_present "$TMP_DIR/onboarding-status.json"

printf '\n\n[3/20] GET /api/onboarding/defaults\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/onboarding/defaults" | tee "$TMP_DIR/onboarding-defaults.json"
assert_onboarding_defaults_response "$TMP_DIR/onboarding-defaults.json"
assert_onboarding_defaults_present "$TMP_DIR/onboarding-defaults.json"

printf '\n\n[4/20] POST /api/onboarding/defaults\n'
curl -sS \
  -X POST \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "$(node - "$TMP_DIR/onboarding-defaults.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
process.stdout.write(JSON.stringify(payload.defaults));
EOF
)" \
  "$BACKEND_URL/api/onboarding/defaults" | tee "$TMP_DIR/onboarding-save.json"
assert_not_error_response "$TMP_DIR/onboarding-save.json"

printf '\n\n[5/20] GET /api/tools/ebay/connectivity\n'
curl -sS -H "$COOKIE_HEADER" "$BACKEND_URL/api/tools/ebay/connectivity" | tee "$TMP_DIR/connectivity.json"
assert_not_error_response "$TMP_DIR/connectivity.json"

printf '\n\n[6/20] POST /api/tools/estimate-market-price\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"query\":$(node -p 'JSON.stringify(process.argv[1])' "$QUERY"),\"limit\":5}" \
  "$BACKEND_URL/api/tools/estimate-market-price" | tee "$TMP_DIR/price.json"
assert_market_price_response "$TMP_DIR/price.json"

printf '\n\n[7/20] POST /api/tools/suggest-ebay-category\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"query\":$(node -p 'JSON.stringify(process.argv[1])' "$QUERY")}" \
  "$BACKEND_URL/api/tools/suggest-ebay-category" | tee "$TMP_DIR/category.json"
assert_not_error_response "$TMP_DIR/category.json"

CATEGORY_ID="$(json_field "$TMP_DIR/category.json" 'bestSuggestion.categoryId')"

printf '\n\n[8/20] POST /api/tools/get-required-item-specifics\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"categoryId\":$(node -p 'JSON.stringify(process.argv[1])' "$CATEGORY_ID")}" \
  "$BACKEND_URL/api/tools/get-required-item-specifics" | tee "$TMP_DIR/item-specifics.json"
assert_not_error_response "$TMP_DIR/item-specifics.json"

PHOTO_URLS_JSON='[]'
ASSET_IDS_JSON='[]'
if [[ ${#PHOTO_ARGS[@]} -gt 0 ]]; then
  printf '\n\n[9/20] POST /api/media/listing-photos\n'
  CURL_PHOTO_ARGS=()
  for photo_path in "${PHOTO_ARGS[@]}"; do
    CURL_PHOTO_ARGS+=(-F "photos=@${photo_path}")
  done

  curl -sS \
    -H "$COOKIE_HEADER" \
    "${CURL_PHOTO_ARGS[@]}" \
    "$BACKEND_URL/api/media/listing-photos" | tee "$TMP_DIR/upload.json"
  assert_uploaded_assets_response "$TMP_DIR/upload.json"

  PHOTO_URLS_JSON="$(node - "$TMP_DIR/upload.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const urls = Array.isArray(payload.assets) ? payload.assets.map((asset) => asset.url).filter(Boolean) : [];
process.stdout.write(JSON.stringify(urls));
EOF
)"

  ASSET_IDS_JSON="$(node - "$TMP_DIR/upload.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ids = Array.isArray(payload.assets) ? payload.assets.map((asset) => asset.assetId).filter(Boolean) : [];
process.stdout.write(JSON.stringify(ids));
EOF
)"

  FIRST_PHOTO_URL="$(node - "$TMP_DIR/upload.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const firstAsset = Array.isArray(payload.assets) ? payload.assets[0] : null;
process.stdout.write(firstAsset?.url || "");
EOF
)"

  printf '\n\n[10/20] GET uploaded media asset\n'
  curl -sSI "$FIRST_PHOTO_URL" | tee "$TMP_DIR/media-head.txt"
  assert_media_fetch_headers "$TMP_DIR/media-head.txt"
else
  printf '\n\n[9/20] POST /api/media/listing-photos skipped (no photo paths passed)\n'
  printf '\n\n[10/20] GET uploaded media asset skipped (no uploaded photos)\n'
fi

SPECIFICS_JSON="$(generate_item_specifics "$TMP_DIR/item-specifics.json")"
PATCH_PAYLOAD="$(build_draft_payload "$CATEGORY_ID" '[]' "$SPECIFICS_JSON")"

printf '\n\n[11/20] POST /api/tools/create-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d '{}' \
  "$BACKEND_URL/api/tools/create-listing-draft" | tee "$TMP_DIR/create-draft.json"
assert_not_error_response "$TMP_DIR/create-draft.json"

DRAFT_ID="$(json_field "$TMP_DIR/create-draft.json" 'draftId')"

printf '\n\n[12/20] GET /api/tools/get-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/get-listing-draft?draftId=$DRAFT_ID" | tee "$TMP_DIR/get-draft.json"
assert_not_error_response "$TMP_DIR/get-draft.json"

printf '\n\n[13/20] GET /api/tools/list-listing-drafts\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/list-listing-drafts" | tee "$TMP_DIR/list-drafts.json"
assert_drafts_response "$TMP_DIR/list-drafts.json"

printf '\n\n[14/20] GET /api/tools/list-media-assets\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/list-media-assets" | tee "$TMP_DIR/list-media.json"
assert_media_assets_response "$TMP_DIR/list-media.json"

if [[ ${#PHOTO_ARGS[@]} -gt 0 ]]; then
  printf '\n\n[15/20] POST /api/tools/attach-media-to-draft\n'
  curl -sS \
    -H "$COOKIE_HEADER" \
    -H "Content-Type: application/json" \
    -d "{\"draftId\":$(node -p 'JSON.stringify(process.argv[1])' "$DRAFT_ID"),\"assetIds\":$ASSET_IDS_JSON}" \
    "$BACKEND_URL/api/tools/attach-media-to-draft" | tee "$TMP_DIR/attach-media.json"
  assert_not_error_response "$TMP_DIR/attach-media.json"

  FIRST_ASSET_ID="$(node - "$TMP_DIR/upload.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const firstAsset = Array.isArray(payload.assets) ? payload.assets[0] : null;
process.stdout.write(firstAsset?.assetId || "");
EOF
)"

  printf '\n\n[16/20] POST /api/tools/remove-media-from-draft\n'
  curl -sS \
    -H "$COOKIE_HEADER" \
    -H "Content-Type: application/json" \
    -d "{\"draftId\":$(node -p 'JSON.stringify(process.argv[1])' "$DRAFT_ID"),\"assetIds\":[$(node -p 'JSON.stringify(process.argv[1])' "$FIRST_ASSET_ID")]}" \
    "$BACKEND_URL/api/tools/remove-media-from-draft" | tee "$TMP_DIR/remove-media.json"
  assert_not_error_response "$TMP_DIR/remove-media.json"

  printf '\n\n[16b] POST /api/tools/attach-media-to-draft (restore)\n'
  curl -sS \
    -H "$COOKIE_HEADER" \
    -H "Content-Type: application/json" \
    -d "{\"draftId\":$(node -p 'JSON.stringify(process.argv[1])' "$DRAFT_ID"),\"assetIds\":[$(node -p 'JSON.stringify(process.argv[1])' "$FIRST_ASSET_ID")]}" \
    "$BACKEND_URL/api/tools/attach-media-to-draft" | tee "$TMP_DIR/attach-media-restore.json"
  assert_not_error_response "$TMP_DIR/attach-media-restore.json"
else
  printf '\n\n[15/20] POST /api/tools/attach-media-to-draft skipped (no uploaded photos)\n'
  printf '\n\n[16/20] POST /api/tools/remove-media-from-draft skipped (no uploaded photos)\n'
fi

printf '\n\n[17/20] POST /api/tools/update-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "$(node - "$DRAFT_ID" "$PATCH_PAYLOAD" <<'EOF'
const fs = require("fs");
const patchPayload = JSON.parse(process.argv[3]);
delete patchPayload.patch.photos;
process.stdout.write(JSON.stringify({
  draftId: process.argv[2],
  patch: patchPayload.patch,
}));
EOF
)" \
  "$BACKEND_URL/api/tools/update-listing-draft" | tee "$TMP_DIR/draft.json"
assert_not_error_response "$TMP_DIR/draft.json"

printf '\n\n[18/20] POST /api/tools/validate-listing-draft\n'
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
  draftId: draftPayload.draftId,
  requiredAspects
}));
EOF
)" \
  "$BACKEND_URL/api/tools/validate-listing-draft" | tee "$TMP_DIR/validate.json"
assert_not_error_response "$TMP_DIR/validate.json"

printf '\n\n[19/20] GET /api/tools/get-user-listings\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/get-user-listings?limit=10" | tee "$TMP_DIR/listings-before.json"
assert_listings_response "$TMP_DIR/listings-before.json"

FIRST_LISTING_OFFER_ID="$(node - "$TMP_DIR/listings-before.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const firstItem = Array.isArray(payload.items) ? payload.items[0] : null;
process.stdout.write(firstItem?.offerId || "");
EOF
)"

printf '\n\n[20/20] GET /api/tools/get-listing-details\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/get-listing-details?offerId=$FIRST_LISTING_OFFER_ID" | tee "$TMP_DIR/listing-details.json"
assert_listing_details_response "$TMP_DIR/listing-details.json"

printf '\n\n[20b] POST /api/tools/create-listing-draft (archive test draft)\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d '{}' \
  "$BACKEND_URL/api/tools/create-listing-draft" | tee "$TMP_DIR/archive-draft-create.json"
assert_not_error_response "$TMP_DIR/archive-draft-create.json"
ARCHIVE_DRAFT_ID="$(json_field "$TMP_DIR/archive-draft-create.json" 'draftId')"
printf '\n\n[20c] POST /api/tools/delete-listing-draft\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "{\"draftId\":$(node -p 'JSON.stringify(process.argv[1])' "$ARCHIVE_DRAFT_ID")}" \
  "$BACKEND_URL/api/tools/delete-listing-draft" | tee "$TMP_DIR/archive-draft.json"
assert_not_error_response "$TMP_DIR/archive-draft.json"

if [[ "$PUBLISH" != "true" ]]; then
  printf '\n\nSmoke test completed. Publish step skipped. Set PUBLISH=true to execute publish/recheck flow.\n'
  exit 0
fi

printf '\n\n[21] POST /api/tools/publish-listing\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  -H "Content-Type: application/json" \
  -d "$(node - "$TMP_DIR/validate.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
process.stdout.write(JSON.stringify({
  confirmed: true,
  draftId: payload.draftId,
}));
EOF
)" \
  "$BACKEND_URL/api/tools/publish-listing" | tee "$TMP_DIR/publish.json"
assert_not_error_response "$TMP_DIR/publish.json"

PUBLISHED_OFFER_ID="$(json_field "$TMP_DIR/publish.json" 'offerId')"
PUBLISHED_LISTING_ID="$(json_field "$TMP_DIR/publish.json" 'listingId')"

printf '\n\n[22] GET /api/tools/get-user-listings (verify published listing)\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/get-user-listings?limit=20" | tee "$TMP_DIR/listings-after.json"
assert_listings_response "$TMP_DIR/listings-after.json"
assert_published_listing_present "$TMP_DIR/listings-after.json" "$PUBLISHED_OFFER_ID" "$PUBLISHED_LISTING_ID"

printf '\n\n[23] GET /api/tools/get-listing-details (published)\n'
curl -sS \
  -H "$COOKIE_HEADER" \
  "$BACKEND_URL/api/tools/get-listing-details?offerId=$PUBLISHED_OFFER_ID" | tee "$TMP_DIR/published-details.json"
assert_listing_details_response "$TMP_DIR/published-details.json"

if [[ "$DESTRUCTIVE" == "true" ]]; then
  printf '\n\n[24] POST /api/tools/revise-listing\n'
  curl -sS \
    -H "$COOKIE_HEADER" \
    -H "Content-Type: application/json" \
    -d "{\"offerId\":$(node -p 'JSON.stringify(process.argv[1])' "$PUBLISHED_OFFER_ID"),\"confirmed\":true,\"patch\":{\"description\":\"Updated by destructive smoke test.\"}}" \
    "$BACKEND_URL/api/tools/revise-listing" | tee "$TMP_DIR/revise.json"
  assert_not_error_response "$TMP_DIR/revise.json"

  printf '\n\n[25] POST /api/tools/end-listing\n'
  curl -sS \
    -H "$COOKIE_HEADER" \
    -H "Content-Type: application/json" \
    -d "{\"offerId\":$(node -p 'JSON.stringify(process.argv[1])' "$PUBLISHED_OFFER_ID"),\"confirmed\":true}" \
    "$BACKEND_URL/api/tools/end-listing" | tee "$TMP_DIR/end.json"
  assert_not_error_response "$TMP_DIR/end.json"

  UNPUBLISHED_OFFER_ID="$(node - "$TMP_DIR/listings-after.json" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const item = (Array.isArray(payload.items) ? payload.items : []).find((entry) => entry.status === "UNPUBLISHED");
process.stdout.write(item?.offerId || "");
EOF
)"

  if [[ -n "$UNPUBLISHED_OFFER_ID" ]]; then
    printf '\n\n[26] POST /api/tools/delete-unpublished-offer\n'
    curl -sS \
      -H "$COOKIE_HEADER" \
      -H "Content-Type: application/json" \
      -d "{\"offerId\":$(node -p 'JSON.stringify(process.argv[1])' "$UNPUBLISHED_OFFER_ID"),\"confirmed\":true}" \
      "$BACKEND_URL/api/tools/delete-unpublished-offer" | tee "$TMP_DIR/delete-unpublished.json"
    assert_not_error_response "$TMP_DIR/delete-unpublished.json"
  else
    printf '\n\n[26] POST /api/tools/delete-unpublished-offer skipped (no unpublished offer available)\n'
  fi
fi

printf '\n\nFlow test completed. Published offer %s listing %s is visible in get-user-listings.\n' "$PUBLISHED_OFFER_ID" "$PUBLISHED_LISTING_ID"
