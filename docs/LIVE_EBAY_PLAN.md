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
- The sample app currently wires one local function tool (`render_altair`) plus built-in Google Search.
- The app streams microphone audio and camera/screen frames into the live session.

Relevant files:

- `src/components/side-panel/SidePanel.tsx`
- `src/components/logger/Logger.tsx`
- `src/lib/genai-live-client.ts`
- `src/components/altair/Altair.tsx`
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

- `get_user_listings`
- `get_listing_details`
- `suggest_ebay_category`
- `get_required_item_specifics`
- `update_listing_draft`
- `validate_listing_draft`
- `score_listing_quality`
- `publish_listing`
- `revise_listing`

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
