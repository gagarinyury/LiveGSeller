# Live eBay Agent Notes

## Goal

Build a live multimodal assistant for eBay listing workflows:

- Understand an item from camera, voice, and text
- Ask follow-up questions for listing details
- Build a validated listing draft JSON visible in the UI
- Review existing listings, score quality, and revise drafts
- Publish listings through eBay APIs only after explicit confirmation

## Current Frontend Reality

- This frontend already uses Gemini Live via `@google/genai`.
- The side-panel switch `Conversations / Tool Use / All` is only a log filter, not a model mode selector.
- Tool calling is already implemented in the client transport.
- The demo `Altair` tool has been removed and replaced by an eBay-oriented listing workspace.
- The app streams microphone audio and camera/screen frames into the live session.
- The live workspace now loads real Gemini tool declarations from the backend and dispatches tool calls back into backend runtime endpoints.
- The control tray now supports:
  - camera switching
  - explicit photo capture
  - backend photo upload during live camera use
- Captured photos are now surfaced in the workspace and auto-attach to the current draft when a `draftId` exists.

Relevant files:

- `src/components/side-panel/SidePanel.tsx`
- `src/components/logger/Logger.tsx`
- `src/lib/genai-live-client.ts`
- `src/components/listing-workspace/ListingWorkspace.tsx`
- `src/components/control-tray/ControlTray.tsx`

## Key Findings

### 1. Live API is the right layer for realtime voice/camera/tool use

Use Gemini Live for:

- Voice interaction
- Camera/video context
- Realtime conversational turn-taking
- Tool / function calling

### 2. Strict JSON schema output should not be the canonical live output

Live API does not support `responseSchema` / `responseMimeType` in live setup.

Implication:

- Do not rely on the live model to produce the authoritative listing JSON directly as a schema-guaranteed response.
- Instead, use tool calls plus backend Zod validation to maintain canonical structured state.

### 3. Canonical listing state should live in app/backend state

Recommended pattern:

- The live agent interviews the seller
- The model calls tools like `update_listing_draft`
- Tool arguments are validated with Zod
- The validated draft JSON is stored server-side or in controlled app state
- The UI renders that draft JSON continuously

### 4. Separate conversational live flow from strict structured extraction when needed

If we need strict normalization from free-form speech into exact JSON:

- Either encode it as tool arguments
- Or call non-live Gemini with `response_json_schema` from the backend

### 5. eBay secrets must stay server-side

Never expose:

- eBay client secret
- token encryption keys
- refresh/access token machinery

Production shape:

- Browser talks to Gemini Live using ephemeral tokens
- Browser or tool handler talks to our backend
- Backend talks to eBay

## Recommended Model Strategy

For the current live multimodal assistant:

- `models/gemini-2.5-flash-native-audio-latest`

Reason:

- Current official models endpoint lists this as the live-capable native-audio model with `bidiGenerateContent`
- This fits voice + image/video + tool use

For strict structured extraction or validation:

- Use standard Gemini API from the backend with structured outputs
- Candidate model: `gemini-2.5-flash` unless quality requirements force a heavier model

## Suggested Tool Set

Backend tools to implement first:

- `suggest_ebay_category`
- `get_required_item_specifics`
- `estimate_market_price`
- `update_listing_draft`
- `validate_listing_draft`
- `publish_listing`

Second-wave tools:

- `get_user_listings`
- `get_listing_details`
- `score_listing_quality`
- `revise_listing`

## Progress Snapshot

Completed:

- Frontend deployed to Cloud Run
- Backend deployed to Cloud Run
- eBay production OAuth keys verified through the official eBay OAuth client
- Full eBay OAuth authorization code flow completed successfully
- Backend now issues Gemini Live ephemeral tokens server-side
- Frontend no longer uses a long-lived Gemini API key in the client bundle
- Backend is configured to persist encrypted seller tokens in Firestore on Cloud Run
- Backend auth is now bound to a browser session instead of a global shared seller state
- Frontend now shows a branded `Connect eBay` gate until the current browser session is authorized
- Backend exposes a disconnect endpoint so the current browser session can be revoked cleanly
- Session auth bug after OAuth callback was fixed so existing session records with encrypted payloads are treated as connected correctly
- Frontend demo graph flow removed and replaced with eBay listing workspace scaffolding
- Live model configuration aligned to the eBay assistant direction
- Current frontend/backend design surfaces are documented for future redesign passes
- Production-like backend test layer for eBay tools is now in place
- Seller-scoped connectivity check now refreshes stored auth and calls a real eBay Account API endpoint
- Read-only pricing endpoint now calls eBay Browse API through an app token and returns normalized market-price data
- Internal operator helper now signs session cookies locally for `curl -> backend -> eBay` verification without exposing raw seller tokens
- All six target tool endpoints are now scaffolded in the backend
- Taxonomy-backed category suggestion and required-item-specifics endpoints now call real eBay APIs
- Draft update and draft validation endpoints now run as backend-native logic with Zod validation
- Seller-scoped onboarding defaults flow is now implemented between eBay auth and Gemini Live bootstrap
- Backend now resolves a stable seller identity from eBay and stores onboarding defaults per seller, not per browser session
- Frontend now blocks on onboarding and only requests a Gemini session after onboarding is complete
- `publish_listing` now depends on saved onboarding defaults and will return onboarding-required if seller setup is missing
- Backend-owned media upload and serving now run through Cloud Run + GCS, not through frontend static assets
- Onboarding save flow now resolves seller setup immediately:
  - merchant location
  - payment policy
  - return policy
  - fulfillment policy
- Marketplace-aware seller setup now supports:
  - `EBAY_US`
  - `EBAY_GB`
  - `EBAY_FR`
  - `EBAY_DE`
  - `EBAY_IT`
  - `EBAY_ES`
  - `EBAY_CA`
  - `EBAY_AU`
- `publish_listing` now runs a real Inventory API flow:
  - resolve seller setup
  - map listing draft to inventory item and offer payloads
  - upsert inventory item
  - create or recreate offer
  - publish offer
- Inventory publish transport no longer depends on `fetch/undici` for the eBay Inventory offer/item path:
  - `https.request` is used for inventory item and offer endpoints because direct live verification showed `fetch` produced false `Accept-Language` failures against eBay while `curl` and `https.request` succeeded
- Operator smoke coverage now has a curl-first script:
  - `scripts/e2e-tools-smoke.sh`
  - stops before publish by design
- Real manual publish has now succeeded on production eBay through our backend:
  - marketplace: `EBAY_FR`
  - listing id: `127746314850`
  - offer id: `132823543011`
  - sku: `EGL-20260315201839-9C2A9843`
- Seller-owned durable draft state is now live in Firestore:
  - `create-listing-draft`
  - `get-listing-draft`
  - `list-listing-drafts`
  - `delete-listing-draft`
- Seller-owned media asset metadata is now persisted separately from draft payloads:
  - `list-media-assets`
  - `attach-media-to-draft`
  - `remove-media-from-draft`
- Listing lifecycle management endpoints now work against real eBay offers:
  - `get-user-listings`
  - `get-listing-details`
  - `revise-listing`
  - `end-listing`
  - `delete-unpublished-offer`
- `update_listing_draft`, `validate_listing_draft`, and `publish_listing` are now `draftId`-aware and operate against canonical server-side draft state
- Marketplace-aware category, specifics, pricing, and publish paths are now aligned to the seller marketplace instead of assuming `EBAY_US`
- Full operator acceptance coverage now exists as a curl-first lifecycle script:
  - non-destructive path covers auth, onboarding, category, specifics, pricing, media upload, draft lifecycle, validation, listings, and listing details
  - destructive path covers revise, withdraw, and delete-unpublished-offer behind explicit flags
- Live verification now proves the lifecycle surface on production eBay:
  - `revise-listing` succeeded on an unpublished offer
  - `delete-unpublished-offer` succeeded on that unpublished offer
  - `publish-listing` succeeded again on a disposable draft after lowering price below the remaining seller limit
  - `revise-listing` succeeded on that published offer
  - `end-listing` successfully withdrew that disposable published offer
- Gemini Tool Adapter Wave 1 is now implemented end-to-end:
  - backend Gemini tool registry exists
  - backend Gemini runtime exists
  - `GET /api/gemini/tools` is live
  - `POST /api/gemini/tools/execute` is live
  - all 17 Wave 1 tools are declared from Zod-backed contracts
  - destructive Gemini tools are blocked behind backend confirmation tokens
  - frontend now loads tool declarations after auth/onboarding
  - frontend now handles `toolcall` events and returns `toolResponse`
  - frontend now shows a blocking `Yes / No` confirmation sheet for destructive actions
  - listing workspace no longer uses `googleSearch` and now reflects live tool-driven state
- Gemini adapter/runtime verification now exists at multiple layers:
  - server registry/runtime tests
  - server route tests
  - frontend workspace dispatch/confirmation tests
  - production verification of `/api/gemini/tools`
  - production verification of `/api/gemini/tools/execute`
- Camera capture flow is now implemented in the live frontend:
  - browser camera enumeration
  - preferred rear-camera startup where supported
  - explicit `Take photo` action
  - `ImageCapture.takePhoto()` primary path
  - canvas fallback capture path
  - upload to backend media endpoint
  - auto-attach to current draft when available
  - thumbnail preview and detach action in workspace media state

Working service URLs:

- Frontend: `https://live-agent-web-44dyqtldla-ew.a.run.app`
- Backend: `https://live-agent-backend-44dyqtldla-ew.a.run.app`
- Current frontend revision: `live-agent-web-00008-d87`
- Current backend revision: `live-agent-backend-00029-c5l`

UI and page map:

- `docs/UI_SURFACES.md`
- `docs/TEST_MATRIX.md`

Confirmed backend endpoints:

- `/api/health`
- `/api/oauth/ebay/status`
- `/api/gemini/session`
- `/api/gemini/tools`
- `/api/gemini/tools/execute`
- `/api/oauth/ebay/disconnect`
- `/api/onboarding/status`
- `/api/onboarding/defaults`
- `/api/tools/ebay/connectivity`
- `/api/tools/suggest-ebay-category`
- `/api/tools/get-required-item-specifics`
- `/api/tools/estimate-market-price`
- `/api/tools/update-listing-draft`
- `/api/tools/validate-listing-draft`
- `/api/tools/publish-listing`
- `/api/tools/create-listing-draft`
- `/api/tools/get-listing-draft`
- `/api/tools/list-listing-drafts`
- `/api/tools/delete-listing-draft`
- `/api/tools/list-media-assets`
- `/api/tools/attach-media-to-draft`
- `/api/tools/remove-media-from-draft`
- `/api/tools/get-user-listings`
- `/api/tools/get-listing-details`
- `/api/tools/revise-listing`
- `/api/tools/end-listing`
- `/api/tools/delete-unpublished-offer`
- `/auth/ebay/start`
- `/auth/ebay/callback`
- `/oauth/ebay/callback`
- `/privacy`
- `/terms`

Operator helper:

- `node scripts/sign-session-cookie.js <session-id> --header`
- `scripts/e2e-tools-smoke.sh [photo1.jpg photo2.jpg ...]`

## Current Stage

Current stage:

- Backend lifecycle surface is complete and curl-verifiable
- Gemini Tool Adapter Wave 1 is implemented
- Frontend live session now has real tool declarations and toolcall dispatch
- Destructive Gemini actions are confirmation-gated
- Live camera flow now has explicit listing-photo capture and camera selection

This means the stack is no longer at “backend preparation”. It is now at:

- first real Gemini-connected eBay agent stage with integrated photo capture

## Immediate Next Steps

1. Run a true live browser verification of Gemini Live issuing:
   - one read-only tool call
   - one destructive tool call paused by confirmation UI
   - one confirmed destructive completion
2. Run a true live browser verification of the new camera flow:
   - switch away from the default camera
   - capture a high-quality photo from the active live stream
   - verify upload to backend media
   - verify auto-attach when a draft exists
3. Replace the current workspace summary cards with richer operator-facing panels:
   - current draft
   - validation issues
   - media gallery
   - seller listings
   - pending confirmations
4. Add a dedicated listings management UI outside the conversation pane:
   - list listings
   - inspect listing details
   - revise
   - withdraw
   - resume from stored drafts
5. Tighten seller setup matching from “compatible fallback” to richer defaults-aware matching where needed.
6. Add broader automated coverage for:
   - listing resolution by `listingId`
   - draft persistence edge cases
   - confirmation token expiry and mismatch paths
   - a Gemini-facing end-to-end integration harness

## Morning Smoke Test

Fast manual verification sequence:

1. Open the frontend:
   - `https://live-agent-web-44dyqtldla-ew.a.run.app`
2. Confirm seller session is already connected and the live workspace loads.
3. Start webcam streaming.
4. Open the camera selector and switch cameras.
5. Press `Take photo`.
6. Confirm:
   - the photo uploads successfully
   - the photo appears in the workspace media card
   - if a draft already exists, the photo shows as `Attached`
7. Tap `Detach` on that photo and confirm the draft media state updates immediately.
8. Start a live conversation and confirm:
   - Gemini can call at least one read-only tool
   - a destructive tool pauses on `Yes / No`

## Tool Development Workflow

How tools should be built and verified:

1. The browser never receives raw eBay tokens.
2. The backend reads the current browser session, loads the encrypted seller token from Firestore, and refreshes/uses it server-side.
3. Tool logic should live in backend services first, with thin endpoint and Gemini-tool adapters over the same service code.
4. Verification should be done with real requests from the backend:
   - `curl` to our backend endpoint
   - backend then calls eBay using the stored seller auth
5. The current `/api/tools/*` endpoints are the intended stable backend surface, not throwaway debug routes.

Practical rule:

- We should test `curl -> our backend -> eBay`
- not `curl -> eBay` with a token copied into the terminal by hand

Reason:

- safer handling of seller auth
- exact parity with production behavior
- easier to reuse in Gemini tools once the endpoint logic is stable

Recommended order for the first tool slice:

1. backend service
2. backend `/api/tools/*` endpoint
3. real eBay request
4. curl verification
5. Gemini tool wrapper
6. frontend/live integration

## eBay Tools V1 Status

Implemented now:

- `GET /api/tools/ebay/connectivity`
  - requires current session-bound eBay auth
  - refreshes seller auth through the stored refresh token
  - calls the eBay Account API
  - returns normalized seller connectivity status
- `POST /api/tools/estimate-market-price`
  - requires current session-bound eBay auth
  - obtains an eBay app token server-side
  - calls the eBay Browse API against active fixed-price listings
  - returns normalized pricing statistics and comparables
- `POST /api/tools/suggest-ebay-category`
  - requires current session-bound eBay auth
  - obtains an eBay app token server-side
  - calls the eBay Taxonomy API for category suggestions
  - returns normalized best suggestion plus ranked alternatives
- `POST /api/tools/get-required-item-specifics`
  - requires current session-bound eBay auth
  - obtains an eBay app token server-side
  - calls the eBay Taxonomy API for aspect metadata
  - returns normalized required and recommended aspects
- `POST /api/tools/update-listing-draft`
  - requires current session-bound eBay auth
  - merges a validated patch into a validated draft
  - returns the updated draft and changed fields
- `POST /api/tools/validate-listing-draft`
  - requires current session-bound eBay auth
  - runs backend validation rules over a draft
  - returns validity, missing fields, missing aspects, warnings, and recommended status
- `POST /api/tools/publish-listing`
  - requires current session-bound eBay auth
  - validates the draft and explicit confirmation
  - currently returns a controlled `501` until the Inventory API publish flow is implemented

Smoke-tested on production backend:

- no cookie -> `412 EBAY_AUTH_REQUIRED`
- connected session -> seller connectivity succeeds
- connected session -> pricing succeeds with normalized comparables
- connected session -> category suggestion succeeds with real Taxonomy data
- connected session -> required item specifics succeed with real Taxonomy data
- connected session -> draft update and validation succeed with backend-native logic
- connected session -> publish endpoint returns explicit `501 PUBLISH_LISTING_NOT_IMPLEMENTED`
- sparse/no-match query -> returns structured empty result with warnings, not a 500
- old seller session after adding `commerce.identity.readonly` -> `412 EBAY_REAUTH_REQUIRED` on onboarding status, which is the expected one-time reconnect requirement

## Onboarding Defaults Status

Implemented now:

- `GET /api/onboarding/status`
  - requires current connected session
  - resolves stable seller identity from eBay
  - checks whether seller-scoped onboarding defaults exist
  - runs read-only readiness checks against eBay
- `GET /api/onboarding/defaults`
  - returns saved defaults for the current seller when present
- `POST /api/onboarding/defaults`
  - validates and stores seller defaults in Firestore
  - does not create eBay locations or policies
  - re-runs readiness checks and returns the current status
- frontend bootstrap now runs:
  - `/api/oauth/ebay/status`
  - `/api/onboarding/status`
  - `/api/gemini/session` only after onboarding is complete

Current operational note:

- because onboarding now depends on eBay identity lookup, existing sellers need one reconnect after deployment so the new `commerce.identity.readonly` scope is granted

## Auth Model Decision

Current decision:

- eBay OAuth is the primary user authorization model for the app.
- Separate Google user login is not required for the current MVP.
- Gemini auth should be brokered by the backend through ephemeral token issuance, but this is infrastructure auth, not end-user identity.

## Recommended UX Flow

1. User shows object on camera
2. Live model identifies likely item and asks for confirmation
3. Backend tool resolves likely eBay category and required fields
4. Live model interviews the user for missing item specifics
5. Tool calls update the canonical listing draft JSON
6. User sees the draft JSON and validation state on screen
7. Model asks for confirmation before publish
8. Backend tool publishes to eBay

## Deployment Notes

Why Cloud Run matters here:

- We need HTTPS for realistic OAuth / callback flows
- We need a backend anyway for eBay auth and secure tool execution
- Local-only frontend testing is fine for UI iteration, but not enough for end-to-end auth validation

This frontend is prepared for Cloud Run source deploy with:

- `Procfile` to serve the production build
- `.gcloudignore` that excludes local secrets and `node_modules`

## Sources

Official Google AI docs used during research:

- Live API overview: https://ai.google.dev/gemini-api/docs/live-api
- Live API capabilities: https://ai.google.dev/gemini-api/docs/live-api/capabilities
- Live API tools: https://ai.google.dev/gemini-api/docs/live-api/tools
- Live WebSockets API reference: https://ai.google.dev/api/live
- Structured outputs: https://ai.google.dev/gemini-api/docs/structured-output
- Function calling: https://ai.google.dev/gemini-api/docs/function-calling
- Deprecations: https://ai.google.dev/gemini-api/docs/deprecations
- Native audio model page: https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-native-audio-preview-12-2025

Checked via official API endpoint:

- `GET https://generativelanguage.googleapis.com/v1beta/models`

Official eBay docs used during implementation:

- OAuth tokens overview: https://developer.ebay.com/api-docs/static/oauth-tokens.html
- Using a refresh token: https://developer.ebay.com/api-docs/static/oauth-auth-code-grant-request.html
- Browse API overview: https://developer.ebay.com/api-docs/buy/static/api-browse.html
- Taxonomy and sell categories: https://developer.ebay.com/api-docs/sell/static/metadata/sell-categories.html
- Inventory item to offer flow: https://developer.ebay.com/api-docs/sell/static/inventory/inventory-item-to-offer.html
