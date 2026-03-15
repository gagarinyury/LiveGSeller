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
- The demo `Altair` tool has been removed and replaced by an eBay-oriented listing workspace placeholder.
- The app streams microphone audio and camera/screen frames into the live session.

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

Working service URLs:

- Frontend: `https://live-agent-web-44dyqtldla-ew.a.run.app`
- Backend: `https://live-agent-backend-44dyqtldla-ew.a.run.app`

UI and page map:

- `docs/UI_SURFACES.md`

Confirmed backend endpoints:

- `/api/health`
- `/api/oauth/ebay/status`
- `/api/gemini/session`
- `/api/oauth/ebay/disconnect`
- `/auth/ebay/start`
- `/auth/ebay/callback`
- `/oauth/ebay/callback`
- `/privacy`
- `/terms`

## Immediate Next Steps

1. Add a server-side eBay connectivity test endpoint that refreshes seller auth from the stored backend token and performs a real eBay API request.
2. Start the first read-only tool as a backend capability:
   - recommended first tool: `estimate_market_price`
   - second likely tool: `suggest_ebay_category`
3. Verify the full end-to-end flow after each tool step:
   - clean browser shows auth gate
   - authorized browser gets Gemini ephemeral auth
   - backend can call eBay using the session-bound seller token
   - frontend live session remains stable
4. Add canonical `ListingDraft` persistence and `update_listing_draft`.
5. Add `validate_listing_draft`.
6. Add publish confirmation flow and `publish_listing`.

## Tool Development Workflow

How tools should be built and verified:

1. The browser never receives raw eBay tokens.
2. The backend reads the current browser session, loads the encrypted seller token from Firestore, and refreshes/uses it server-side.
3. Tool logic should live behind backend endpoints or backend tool handlers first.
4. Verification should be done with real requests from the backend:
   - `curl` to our backend endpoint
   - backend then calls eBay using the stored seller auth
5. If needed, temporary debug endpoints can be added for read-only verification and removed once the tool is stable.

Practical rule:

- We should test `curl -> our backend -> eBay`
- not `curl -> eBay` with a token copied into the terminal by hand

Reason:

- safer handling of seller auth
- exact parity with production behavior
- easier to reuse in Gemini tools once the endpoint logic is stable

Recommended order for the first tool slice:

1. backend endpoint
2. real eBay request
3. curl verification
4. Gemini tool wrapper
5. frontend/live integration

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
