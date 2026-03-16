# eBay Agent Test Matrix

## Purpose

This matrix defines the minimum evidence required before the Gemini adapter layer is allowed to call the backend lifecycle surface.

Rule:

- Gemini adapters may only wrap backend services that already have:
  - a stable endpoint contract
  - a known success shape
  - known controlled failure shapes
  - live verification where the operation touches real eBay state

## Why This Exists

Recent failures were not “AI failures”. They were backend integration mismatches:

- marketplace mismatch between `EBAY_US` metadata calls and `EBAY_FR` publish flow
- real seller-limit rejection from eBay on publish
- shell/request-shape mistakes during operator verification

Without this matrix, Gemini would only make those failures harder to debug because the model would sit above an unnormalized backend.

## Readiness Gate For Gemini

Before Gemini tool adapters are added, each backend capability must satisfy:

1. Contract covered
2. Mapping covered if payload translation exists
3. Live eBay verification completed for read or write paths
4. Failure modes normalized into controlled backend errors
5. Included in the curl acceptance suite when practical

If one of these is missing, the capability is still a backend experiment, not an agent-safe tool.

## Layers

### 1. Contract Tests

Purpose:

- verify endpoint input validation
- verify success response shape
- verify controlled error shape

Expected evidence:

- automated server test or deterministic curl check

Coverage status:

| Endpoint | Contract Status | Notes |
| --- | --- | --- |
| `GET /api/oauth/ebay/status` | Live verified | Session-bound auth state |
| `GET /api/onboarding/status` | Live verified | Connected + readiness summary |
| `GET /api/onboarding/defaults` | Live verified | Returns saved defaults or null |
| `POST /api/onboarding/defaults` | Live verified | Saves defaults and returns readiness |
| `GET /api/tools/ebay/connectivity` | Live verified | Seller-scoped eBay account call |
| `POST /api/tools/estimate-market-price` | Server-tested + live verified | Read-only |
| `POST /api/tools/suggest-ebay-category` | Live verified | Taxonomy-backed |
| `POST /api/tools/get-required-item-specifics` | Live verified | Taxonomy-backed |
| `POST /api/media/listing-photos` | Live verified | Multipart upload |
| `GET /media/listing-photos/:assetName` | Live verified | Public image fetch |
| `POST /api/tools/create-listing-draft` | Live verified | Seller-owned draft |
| `GET /api/tools/get-listing-draft` | Live verified | Seller-owned draft lookup |
| `GET /api/tools/list-listing-drafts` | Live verified | Seller-owned draft list |
| `POST /api/tools/delete-listing-draft` | Live verified | Archive semantics |
| `GET /api/tools/list-media-assets` | Live verified | Seller-owned assets |
| `POST /api/tools/attach-media-to-draft` | Live verified | Mutates stored draft |
| `POST /api/tools/remove-media-from-draft` | Live verified | Mutates stored draft |
| `POST /api/tools/update-listing-draft` | Server-tested + live verified | `draftId`-aware |
| `POST /api/tools/validate-listing-draft` | Server-tested + live verified | `draftId`-aware |
| `GET /api/tools/get-user-listings` | Live verified | Inventory + offer merge |
| `GET /api/tools/get-listing-details` | Live verified | Normalized offer/detail view |
| `POST /api/tools/publish-listing` | Server-tested + live verified | Real publish and real failure cases |
| `POST /api/tools/revise-listing` | Live verified | Published + unpublished paths verified |
| `POST /api/tools/end-listing` | Live verified | Withdraw path verified |
| `POST /api/tools/delete-unpublished-offer` | Live verified | Delete path verified |

### 2. Mapping Tests

Purpose:

- verify our normalization logic independently of eBay transport

Critical mappings:

- draft condition -> eBay inventory condition
- marketplace -> currency + content language
- draft item specifics -> eBay aspects payload
- offer + inventory item -> normalized draft shape
- managed media URL allowlist

Expected evidence:

- automated server tests

Current status:

| Mapping Area | Status | Notes |
| --- | --- | --- |
| Draft -> inventory/offer payload | Covered | `map-listing-draft-to-ebay` tests exist |
| Unsupported condition rejection | Covered | Automated server test exists |
| Foreign image URL rejection | Covered | Automated server test exists |
| Price estimation normalization | Covered | Automated server test exists |
| Marketplace-aware category/specs/pricing | Live verified | Fixed after `EBAY_US` vs `EBAY_FR` mismatch |
| Offer/inventory -> normalized draft | Partially covered | Live verified through `get-listing-details`, no dedicated server test yet |

## Contract Schema Layer

Backend tool outputs now also have explicit Zod contracts in:

- `/Users/yurygagarin/code/EbayGemini/server/lib/tool-contract-schemas.js`

These schemas are intended to become the handoff contract for future Gemini tool adapters.

Current automated Gemini-readiness suite:

- `/Users/yurygagarin/code/EbayGemini/tests/gemini-readiness-contracts.test.js`

What it validates:

- draft lifecycle outputs
- media attach/remove/list outputs
- listings list and details outputs
- revise/end/delete outputs
- publish output
- update/validate draft outputs

Meaning:

- we now test not only “business logic works”
- we also test “the resulting JSON shape is safe to expose to Gemini tool adapters”

## Gemini Tool Adapter Layer

Gemini-facing layer now exists in production:

- `/Users/yurygagarin/code/EbayGemini/server/gemini-tools/registry.js`
- `/Users/yurygagarin/code/EbayGemini/server/gemini-tools/runtime.js`
- `/Users/yurygagarin/code/EbayGemini/server/routes/gemini-tools.js`

Wave 1 tool count:

- `17`

Runtime policy:

- non-destructive tools execute immediately
- destructive tools require a confirmation token
- tool declarations are generated from Zod-backed input schemas
- runtime output is validated against the same backend output contracts already used for Gemini readiness

Current automated coverage:

- `/Users/yurygagarin/code/EbayGemini/tests/gemini-tool-runtime.test.js`
- `/Users/yurygagarin/code/EbayGemini/tests/gemini-tools-routes.test.js`
- `/Users/yurygagarin/code/EbayGemini/src/components/listing-workspace/ListingWorkspace.test.tsx`

What these now prove:

- registry exposes the full Wave 1 tool set
- declaration generation works against the real tool input schemas
- runtime executes read-only tools successfully
- destructive tools return `CONFIRMATION_REQUIRED` without a token
- destructive tools succeed with a valid token
- route layer returns:
  - `412 EBAY_AUTH_REQUIRED`
  - `409 CONFIRMATION_REQUIRED`
  - `200` on valid execution
- frontend loads declarations, dispatches `toolcall`, returns `toolResponse`, and pauses destructive actions behind `Yes / No`

### Frontend Live Camera And Workspace Verification

Purpose:

- verify the browser-side live agent shell, not just backend lifecycle endpoints

Manual evidence required on the deployed frontend:

| Area | Expected Behavior | Status |
| --- | --- | --- |
| Live workspace bootstrap | After auth + onboarding, the workspace loads with Gemini tool declarations from backend | Deployed, manual verification pending |
| Camera startup | Webcam starts from the control tray | Deployed, manual verification pending |
| Camera enumeration | Camera menu lists available `videoinput` devices after permission is granted | Deployed, manual verification pending |
| Rear camera preference | Mobile browsers prefer the environment camera on first start when supported | Deployed, manual verification pending |
| Explicit capture | `Take photo` captures from the active stream instead of saving low-res live frames | Deployed, manual verification pending |
| Backend upload | Captured photo uploads through `/api/media/listing-photos` and returns a real media asset | Deployed, manual verification pending |
| Workspace media state | Uploaded photo appears in the media card with thumbnail and staged/attached status | Deployed, manual verification pending |
| Auto-attach to draft | If a `draftId` exists, the captured asset auto-attaches to the current draft | Deployed, manual verification pending |
| Detach flow | `Detach` removes the asset from the draft without deleting the underlying media asset | Deployed, manual verification pending |
| Destructive tool confirmation | `publish`, `revise`, `end`, and `delete-unpublished-offer` pause on `Yes / No` | Deployed, manual verification pending |

Current deployed frontend revision:

- `live-agent-web-00008-d87`

### 3. Live eBay Integration Matrix

Purpose:

- verify actual eBay behavior, not only our assumptions

Current verified live scenarios:

| Scenario | Status | Evidence |
| --- | --- | --- |
| Connected seller session | Verified | `oauth/status`, `connectivity` |
| Onboarding complete + seller setup resolved | Verified | `onboarding/status` |
| Media upload and serve | Verified | upload + direct image GET |
| Draft create/list/get/archive | Verified | live curl suite |
| Publish success | Verified | real listings created on `EBAY_FR` |
| Publish failure on seller limit | Verified | eBay returned controlled `EBAY_PUBLISH_FAILED` |
| Revise unpublished offer | Verified | live curl call succeeded |
| Revise published listing | Verified | live curl call succeeded |
| Withdraw published listing | Verified | live `end-listing` succeeded |
| Delete unpublished offer | Verified | live delete succeeded |

Still useful to add later:

- seller session expired -> `EBAY_REAUTH_REQUIRED`
- onboarding missing -> onboarding-required publish failure
- seller setup partial -> explicit setup failure

### 4. Marketplace Matrix

Purpose:

- stop hidden marketplace assumptions before they reach publish

Minimum supported marketplaces in backend setup:

- `EBAY_US`
- `EBAY_GB`
- `EBAY_FR`
- `EBAY_DE`
- `EBAY_IT`
- `EBAY_ES`
- `EBAY_CA`
- `EBAY_AU`

Current evidence level:

| Marketplace | Read-only Evidence | Publish Evidence | Notes |
| --- | --- | --- | --- |
| `EBAY_FR` | Strong | Strong | Real seller account used |
| `EBAY_US` | Code-path support | None | No live seller verification yet |
| `EBAY_GB` | Code-path support | None | No live seller verification yet |
| `EBAY_DE` | Code-path support | None | No live seller verification yet |
| `EBAY_IT` | Code-path support | None | No live seller verification yet |
| `EBAY_ES` | Code-path support | None | No live seller verification yet |
| `EBAY_CA` | Code-path support | None | No live seller verification yet |
| `EBAY_AU` | Code-path support | None | No live seller verification yet |

Interpretation:

- Gemini can safely target the currently proven seller marketplace first
- “Supported in code” is not the same as “proven in production”

### 5. Failure Matrix

Purpose:

- normalize external errors into stable backend behavior

Current known failure classes:

| Failure | Backend Code/Behavior | Status |
| --- | --- | --- |
| Missing session / not connected | `EBAY_AUTH_REQUIRED` | Verified |
| Token/session stale | `EBAY_REAUTH_REQUIRED` | Previously verified live |
| Invalid tool input | `INVALID_TOOL_INPUT` or explicit 400 code | Verified |
| Unsupported condition | Controlled validation failure | Server-tested |
| Foreign media URL | `UNMANAGED_MEDIA_URL` | Server-tested |
| Missing required aspects | `EBAY_PUBLISH_FAILED` with `missingAspectNames` | Verified during earlier FR publish work |
| Seller limit exceeded | `EBAY_PUBLISH_FAILED` with `failureStage=publish` | Verified live |
| End unpublished offer | `OFFER_NOT_PUBLISHED` | Contract defined, live negative case still useful |
| Delete published offer | `OFFER_NOT_UNPUBLISHED` | Contract defined, live negative case still useful |
| Missing confirmation on side effect | explicit confirmation-required 400 | Contract defined, should be added to automated suite |

## Acceptance Suites

### A. Non-Destructive Happy Path

Current script:

- `/Users/yurygagarin/code/EbayGemini/scripts/e2e-tools-smoke.sh`

Current coverage:

1. OAuth status
2. Onboarding status
3. Onboarding defaults read
4. Onboarding defaults save
5. eBay connectivity
6. Market price estimate
7. Category suggestion
8. Required item specifics
9. Media upload
10. Media asset fetch
11. Draft create
12. Draft get
13. Draft list
14. Media asset list
15. Attach media
16. Remove media
17. Restore media
18. Draft update
19. Draft validate
20. Listings list
21. Listing details
22. Draft archive smoke
23. Optional publish
24. Optional post-publish verification

Recommended browser-side smoke sequence in addition to the curl suite:

1. Open `/`
2. Confirm the workspace loads after auth/onboarding
3. Start webcam
4. Switch cameras from the camera menu
5. Capture one photo
6. Confirm thumbnail appears in the media card
7. If a draft exists, confirm the photo becomes `Attached`
8. Detach the photo and confirm the draft media state updates
9. Trigger one read-only Gemini tool call
10. Trigger one destructive Gemini tool call and verify the confirmation sheet appears

### B. Destructive Lifecycle Suite

Current coverage behind `DESTRUCTIVE=true`:

- `revise-listing`
- `end-listing`
- `delete-unpublished-offer`

Rule:

- destructive suite must always operate on disposable offers/listings, never on operator-chosen long-lived listings

### C. Negative/Failure Suite

Not yet split into its own script. Recommended next artifact:

- `/Users/yurygagarin/code/EbayGemini/scripts/e2e-tools-failure-matrix.sh`

Current status:

- implemented
- live-verified against the production backend
- all expected controlled error codes matched

Recommended first scenarios:

- publish without `confirmed`
- revise without `confirmed`
- end without `confirmed`
- delete unpublished without `confirmed`
- publish with foreign image URL
- publish with missing aspect
- publish above seller limit
- delete published offer
- end unpublished offer

Currently covered live by the failure matrix:

- `PUBLISH_CONFIRMATION_REQUIRED`
- `UNMANAGED_MEDIA_URL`
- `REVISE_CONFIRMATION_REQUIRED`
- `END_CONFIRMATION_REQUIRED`
- `DELETE_CONFIRMATION_REQUIRED`
- `OFFER_NOT_UNPUBLISHED`
- `OFFER_NOT_PUBLISHED`

## What Must Be True Before Gemini

This gate has now been satisfied for the current Wave 1 scope.

Reason:

1. Gemini adds another interpretation layer.
2. If backend failures are not already normalized, the model will amplify ambiguity instead of hiding it.
3. Live multimodal debugging is slower than curl debugging.
4. Tool adapters should be thin wrappers over already-proven behavior.
5. The current backend now has enough lifecycle surface to act like the agent itself.

Practical rule:

- if a capability cannot be trusted by `curl`, it should not be trusted by Gemini

Current interpretation:

- backend lifecycle surface is trusted by `curl`
- Gemini adapters are now thin wrappers over that trusted surface
- remaining Gemini work is no longer backend normalization; it is live conversational verification, browser smoke coverage, and UX refinement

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
   - negative side-effect confirmation requirements
4. Add a second live seller account when available to verify at least one non-FR marketplace.
