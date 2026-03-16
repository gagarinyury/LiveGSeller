# eBay Agent Test Matrix

## Purpose

This matrix defines proof levels for the current eBay backend and Gemini-connected agent surface.

Proof categories used in this document:

- `code-supported`
- `test-covered`
- `live-verified`
- `production-proven`

Interpretation:

- `code-supported` means the repo has an implementation path
- `test-covered` means automated tests cover the behavior or contract
- `live-verified` means the behavior has been exercised against the deployed stack
- `production-proven` means it has strong live evidence under real usage, not just one technical smoke run

## Current Proof Boundaries

Currently safe to describe as production-proven:

- backend lifecycle surface on the current seller flow, primarily `EBAY_FR`
- same-origin mobile OAuth callback handoff on the unified backend deployment
- planner/state-machine orchestration exists in production code and has automated coverage
- structured agent/tool audit logging exists in production code and has automated coverage

Currently not yet safe to describe as production-proven:

- stable browser Gemini Live connect plus first tool call under real user conditions
- account-specific onboarding readiness for newly connected sellers across marketplaces

## Contract Layer

Purpose:

- verify endpoint input validation
- verify success response shape
- verify controlled error shape

Coverage status:

| Endpoint | Proof Level | Notes |
| --- | --- | --- |
| `GET /api/oauth/ebay/status` | `live-verified` | Session-bound auth state |
| `GET /api/onboarding/status` | `live-verified` | Connected + readiness summary |
| `GET /api/onboarding/defaults` | `live-verified` | Returns saved defaults or null |
| `POST /api/onboarding/defaults` | `live-verified` | Saves defaults and returns readiness |
| `GET /api/tools/ebay/connectivity` | `live-verified` | Seller-scoped eBay account call |
| `POST /api/tools/estimate-market-price` | `test-covered` + `live-verified` | Read-only |
| `POST /api/tools/suggest-ebay-category` | `live-verified` | Taxonomy-backed |
| `POST /api/tools/get-required-item-specifics` | `live-verified` | Taxonomy-backed |
| `POST /api/media/listing-photos` | `live-verified` | Multipart upload |
| `GET /media/listing-photos/:assetName` | `live-verified` | Public image fetch |
| `POST /api/tools/create-listing-draft` | `live-verified` | Seller-owned draft |
| `GET /api/tools/get-listing-draft` | `live-verified` | Seller-owned draft lookup |
| `GET /api/tools/list-listing-drafts` | `live-verified` | Seller-owned draft list |
| `POST /api/tools/delete-listing-draft` | `live-verified` | Archive semantics |
| `GET /api/tools/list-media-assets` | `live-verified` | Seller-owned assets |
| `POST /api/tools/attach-media-to-draft` | `live-verified` | Mutates stored draft |
| `POST /api/tools/remove-media-from-draft` | `live-verified` | Mutates stored draft |
| `POST /api/tools/update-listing-draft` | `test-covered` + `live-verified` | `draftId`-aware |
| `POST /api/tools/validate-listing-draft` | `test-covered` + `live-verified` | `draftId`-aware |
| `GET /api/tools/get-user-listings` | `live-verified` | Inventory + offer merge |
| `GET /api/tools/get-listing-details` | `live-verified` | Normalized offer/detail view |
| `POST /api/tools/publish-listing` | `test-covered` + `live-verified` | Real publish and real failure cases |
| `POST /api/tools/revise-listing` | `live-verified` | Published + unpublished paths verified |
| `POST /api/tools/end-listing` | `live-verified` | Withdraw path verified |
| `POST /api/tools/delete-unpublished-offer` | `live-verified` | Delete path verified |

## Mapping Layer

Purpose:

- verify our normalization logic independently of eBay transport

Current status:

| Mapping Area | Proof Level | Notes |
| --- | --- | --- |
| Draft -> inventory/offer payload | `test-covered` | `map-listing-draft-to-ebay` tests exist |
| Unsupported condition rejection | `test-covered` | Automated server test exists |
| Foreign image URL rejection | `test-covered` | Automated server test exists |
| Price estimation normalization | `test-covered` | Automated server test exists |
| Marketplace-aware category/specs/pricing | `live-verified` | Fixed after `EBAY_US` vs `EBAY_FR` mismatch |
| Offer/inventory -> normalized draft | `live-verified` with partial test coverage | Verified through `get-listing-details`, no dedicated server test yet |

## Gemini Runtime Layer

Backend tool outputs have explicit Zod contracts in:

- `server/lib/tool-contract-schemas.js`

Gemini-facing runtime exists in:

- `server/gemini-tools/registry.js`
- `server/gemini-tools/runtime.js`
- `server/routes/gemini-tools.js`

Current proof:

| Area | Proof Level | Notes |
| --- | --- | --- |
| Tool registry and declarations | `test-covered` | Runtime tests exist |
| Runtime execution of read-only tools | `test-covered` | Runtime tests exist |
| Confirmation requirement for destructive tools | `test-covered` + `live-verified` | Runtime + route tests and deployed behavior |
| Frontend `toolcall -> execute -> toolResponse` wiring | `test-covered` | Workspace tests exist |
| Fully reliable live conversational tool roundtrip | `live-verified once` + `repeatable via CLI`, not yet broad `production-proven` | Browser disconnects still occur, but the CLI harness now proves real toolcall -> backend -> toolResponse loops against production |

## Frontend Live And Camera Layer

Purpose:

- verify the browser-side live shell, not just backend lifecycle endpoints

| Area | Expected Behavior | Proof Level |
| --- | --- | --- |
| Live workspace bootstrap | After auth + onboarding, workspace loads with Gemini tool declarations from backend | `code-supported` + `test-covered`, not yet `production-proven` |
| Camera startup | Webcam starts from the control tray | `code-supported` + `test-covered` |
| Camera enumeration | Camera menu lists available `videoinput` devices after permission | `code-supported` |
| Rear camera preference | Mobile browsers prefer the environment camera on first start where supported | `code-supported` |
| Explicit capture | `Take photo` captures from the active stream | `code-supported` + `test-covered` |
| Backend upload | Captured photo uploads through `/api/media/listing-photos` | `code-supported` |
| Workspace media state | Uploaded photo appears with thumbnail and staged/attached state | `code-supported` + `test-covered` |
| Auto-attach to draft | Captured asset auto-attaches when a `draftId` exists | `code-supported` |
| Detach flow | `Detach` removes the asset from the draft without deleting the media asset | `code-supported` |
| Destructive tool confirmation | `publish`, `revise`, `end`, and `delete-unpublished-offer` pause on `Yes / No` | `code-supported` + `test-covered`, not yet `production-proven` |

## Live eBay Integration Layer

Purpose:

- verify actual eBay behavior, not only our assumptions

Current verified live scenarios:

| Scenario | Proof Level | Evidence |
| --- | --- | --- |
| Connected seller session | `live-verified` | `oauth/status`, `connectivity` |
| Onboarding complete + seller setup resolved | `live-verified` | `onboarding/status` |
| Media upload and serve | `live-verified` | upload + direct image GET |
| Draft create/list/get/archive | `live-verified` | live curl suite |
| Publish success | `production-proven` on current seller flow | Real listings created on `EBAY_FR` |
| Publish failure on seller limit | `live-verified` | Controlled `EBAY_PUBLISH_FAILED` |
| Revise unpublished offer | `live-verified` | live curl call succeeded |
| Revise published listing | `live-verified` | live curl call succeeded |
| Withdraw published listing | `live-verified` | live `end-listing` succeeded |
| Delete unpublished offer | `live-verified` | live delete succeeded |
| Live-agent publish flow via CLI harness | `repeatable via CLI` | Real live-agent sessions reached draft, review, and publish with real photos |
| Live-agent full seller loop via CLI harness | `live-verified once` | Publish is live-agent-driven; revise/end now run through the same 5-tool surface in the proof harness |

## Marketplace Layer

Purpose:

- stop hidden marketplace assumptions before they reach publish

| Marketplace | Proof Level | Notes |
| --- | --- | --- |
| `EBAY_FR` | `production-proven` | Real seller account used |
| `EBAY_US` | `code-supported` | No live seller verification yet |
| `EBAY_GB` | `code-supported` | No live seller verification yet |
| `EBAY_DE` | `code-supported` | No live seller verification yet |
| `EBAY_IT` | `code-supported` | No live seller verification yet |
| `EBAY_ES` | `code-supported` | No live seller verification yet |
| `EBAY_CA` | `code-supported` | No live seller verification yet |
| `EBAY_AU` | `code-supported` | No live seller verification yet |

## Failure Layer

Purpose:

- normalize external errors into stable backend behavior

| Failure | Backend Code/Behavior | Proof Level |
| --- | --- | --- |
| Missing session / not connected | `EBAY_AUTH_REQUIRED` | `live-verified` |
| Token/session stale | `EBAY_REAUTH_REQUIRED` | `live-verified` historically |
| Invalid tool input | explicit 400 / invalid input code | `test-covered` |
| Unsupported condition | Controlled validation failure | `test-covered` |
| Foreign media URL | `UNMANAGED_MEDIA_URL` | `test-covered` |
| Missing required aspects | `EBAY_PUBLISH_FAILED` with `missingAspectNames` | `live-verified` |
| Seller limit exceeded | `EBAY_PUBLISH_FAILED` with `failureStage=publish` | `live-verified` |
| End unpublished offer | `OFFER_NOT_PUBLISHED` | `test-covered`; more negative live proof still useful |
| Delete published offer | `OFFER_NOT_UNPUBLISHED` | `test-covered`; more negative live proof still useful |
| Missing confirmation on side effect | Controlled confirmation-required error | `test-covered` + `live-verified` |

## Additional Proof Rows

| Area | Current Proof Level | Notes |
| --- | --- | --- |
| Mobile OAuth bootstrap/handoff on unified backend origin | `live-verified` with successful same-origin phone traces | Cross-origin cookie failure was observed on the retired split web/backend deployment, not on the unified backend deployment |
| Account-specific onboarding readiness after OAuth | `live-verified` as problematic, not `production-proven` | Some seller accounts now fail at `GET /api/onboarding/status` with downstream eBay `400/500` behavior after successful OAuth |
| Live session connect + first tool call | `repeatable via CLI`, not yet browser `production-proven` | One connect-level retry is acceptable in the CLI gate; browser/mobile still shows disconnects |
| Destructive confirmation flow in live UI | `test-covered` + partial deployed evidence | Stronger browser proof still needed |
| Tool audit logging | `code-supported` + `test-covered` + deployed | Search Cloud Logging via `jsonPayload.kind="agent_audit_event"` |
| Planner/state-machine behavior | `code-supported` + `test-covered` + `live-verified` | Planner runs in `gemini_structured` mode when the backend model is enabled |

## Acceptance Suites

Current acceptance artifacts:

- `scripts/e2e-tools-smoke.sh`
- `scripts/e2e-tools-failure-matrix.sh`
- `scripts/live-cli.js --scenario publish-flow`
- `scripts/live-cli.js --scenario full-seller-loop`

Current interpretation:

- backend lifecycle surface is trusted by `curl`
- the live CLI harness is now the canonical non-browser acceptance gate
- planner/state/audit orchestration is implemented; the remaining gap is live browser reliability, not missing backend architecture

## Recommended Next Testing Work

1. Add dedicated server tests for:
   - normalized listing reconstruction
   - listing resolution by `offerId` and `listingId`
2. Add targeted tests for confirmation token expiry and mismatch cases.
3. Add one browser-driven Gemini Live verification harness that proves:
   - declarations are loaded into the live config
   - one read-only tool call round-trips from Gemini to backend and back
   - one destructive tool call pauses on confirmation UI
   - confirm executes it
   - reject sends a structured cancellation response
4. Keep hardening browser/mobile live reliability until the CLI proof is also repeatable in the UI.
5. Add dedicated acceptance runs for resume-existing-draft and controlled-failure flows.
6. Add a second live seller account when available to verify at least one non-FR marketplace.
