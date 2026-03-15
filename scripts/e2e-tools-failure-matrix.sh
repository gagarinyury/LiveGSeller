#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_URL="${BACKEND_URL:-https://live-agent-backend-44dyqtldla-ew.a.run.app}"
COOKIE_HEADER="${SESSION_COOKIE_HEADER:-}"
TMP_DIR="$(mktemp -d)"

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

  printf 'Set SESSION_ID or SESSION_COOKIE_HEADER before running this failure matrix.\n' >&2
  exit 1
}

extract_listing_offer_ids() {
  local file_path="$1"
  node - "$file_path" <<'EOF'
const fs = require("fs");
const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const items = Array.isArray(payload.items) ? payload.items : [];
const published = items.find((item) => item.status === "PUBLISHED");
const unpublished = items.find((item) => item.status === "UNPUBLISHED");
if (!published) {
  process.stderr.write("No published offer found for failure matrix.\n");
  process.exit(1);
}
if (!unpublished) {
  process.stderr.write("No unpublished offer found for failure matrix.\n");
  process.exit(1);
}
process.stdout.write(JSON.stringify({
  publishedOfferId: published.offerId,
  unpublishedOfferId: unpublished.offerId,
}));
EOF
}

assert_error_code() {
  local file_path="$1"
  local expected_code="$2"
  node - "$file_path" "$expected_code" <<'EOF'
const fs = require("fs");
const [filePath, expectedCode] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(filePath, "utf8"));
if (payload?.ok !== false) {
  process.stderr.write(`Expected controlled error ${expectedCode}, but response was not ok:false.\n`);
  process.exit(1);
}
if (payload.code !== expectedCode) {
  process.stderr.write(`Expected error code ${expectedCode}, got ${payload.code || "undefined"}.\n`);
  process.exit(1);
}
EOF
}

print_step() {
  printf '\n[%s] %s\n' "$1" "$2"
}

require_cookie

LISTINGS_FILE="$TMP_DIR/listings.json"
DRAFT_FILE="$TMP_DIR/draft.json"
RESPONSE_FILE="$TMP_DIR/response.json"
IDS_FILE="$TMP_DIR/ids.json"

print_step "1/8" "GET /api/tools/get-user-listings"
curl -sS \
  "$BACKEND_URL/api/tools/get-user-listings?limit=100" \
  -H "$COOKIE_HEADER" \
  > "$LISTINGS_FILE"
cat "$LISTINGS_FILE"
extract_listing_offer_ids "$LISTINGS_FILE" > "$IDS_FILE"
PUBLISHED_OFFER_ID="$(node -e 'const fs=require("fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(x.publishedOfferId);' "$IDS_FILE")"
UNPUBLISHED_OFFER_ID="$(node -e 'const fs=require("fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(x.unpublishedOfferId);' "$IDS_FILE")"

cat > "$DRAFT_FILE" <<'EOF'
{
  "confirmed": true,
  "draft": {
    "itemType": "laptop",
    "title": "Apple MacBook Air M4 13 pouces 16 Go 256 Go Argent",
    "condition": "used_excellent",
    "price": 699,
    "quantity": 1,
    "categoryId": "111422",
    "itemSpecifics": {
      "Marque": "Apple",
      "Taille d'écran": "13 in",
      "Processeur": "Apple M4",
      "Taille de la RAM": "16 Go",
      "Capacité du SSD": "256 Go"
    },
    "photos": [
      "https://images.example.net/not-managed.jpg"
    ],
    "description": "Failure matrix draft",
    "shipping": {},
    "status": "draft"
  }
}
EOF

print_step "2/8" "POST /api/tools/publish-listing without confirmed"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/publish-listing" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data '{"draft":{"itemType":"laptop","title":"x","condition":"used_excellent","price":1,"quantity":1,"categoryId":"111422","itemSpecifics":{"Marque":"Apple","Taille d'\''écran":"13 in","Processeur":"Apple M4"},"photos":["https://live-agent-backend-44dyqtldla-ew.a.run.app/media/listing-photos/placeholder.jpg"],"description":"x","shipping":{},"status":"draft"}}' \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "PUBLISH_CONFIRMATION_REQUIRED"

print_step "3/8" "POST /api/tools/publish-listing with foreign media URL"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/publish-listing" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data-binary @"$DRAFT_FILE" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "UNMANAGED_MEDIA_URL"

print_step "4/8" "POST /api/tools/revise-listing without confirmed"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/revise-listing" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data "{\"offerId\":\"$PUBLISHED_OFFER_ID\",\"patch\":{\"price\":555}}" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "REVISE_CONFIRMATION_REQUIRED"

print_step "5/8" "POST /api/tools/end-listing without confirmed"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/end-listing" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data "{\"offerId\":\"$PUBLISHED_OFFER_ID\"}" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "END_CONFIRMATION_REQUIRED"

print_step "6/8" "POST /api/tools/delete-unpublished-offer without confirmed"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/delete-unpublished-offer" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data "{\"offerId\":\"$UNPUBLISHED_OFFER_ID\"}" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "DELETE_CONFIRMATION_REQUIRED"

print_step "7/8" "POST /api/tools/delete-unpublished-offer on a published listing"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/delete-unpublished-offer" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data "{\"offerId\":\"$PUBLISHED_OFFER_ID\",\"confirmed\":true}" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "OFFER_NOT_UNPUBLISHED"

print_step "8/8" "POST /api/tools/end-listing on an unpublished offer"
curl -sS -X POST \
  "$BACKEND_URL/api/tools/end-listing" \
  -H "$COOKIE_HEADER" \
  -H 'Content-Type: application/json' \
  --data "{\"offerId\":\"$UNPUBLISHED_OFFER_ID\",\"confirmed\":true}" \
  > "$RESPONSE_FILE"
cat "$RESPONSE_FILE"
assert_error_code "$RESPONSE_FILE" "OFFER_NOT_PUBLISHED"

printf '\nFailure matrix completed. All expected controlled errors were returned.\n'
