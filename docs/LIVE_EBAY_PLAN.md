# Live eBay Agent Plan

## Current Stage

Current stage as of March 2026:

- `Gemini Tool Adapter Wave 1 implemented`

The stack is no longer at backend preparation. It now has:

- a production eBay backend lifecycle surface
- a Gemini tool registry and runtime
- frontend Live tool declaration loading and toolcall dispatch
- destructive action confirmation gating
- live camera photo capture wired into backend media upload
- a single-origin Cloud Run deployment path where the backend serves the production React build

## What Is Proven

The following are implemented and proven by code, tests, live curl verification, or verified production logs:

- session-bound eBay auth and onboarding
- same-origin mobile OAuth handoff on the unified backend deployment
- seller-scoped onboarding defaults
- backend-owned media upload and public media serving
- seller-owned drafts and media asset metadata
- marketplace-aware category, specifics, pricing, and publish flow
- listing lifecycle actions:
  - publish
  - get user listings
  - get listing details
  - revise listing
  - end listing
  - delete unpublished offer
- Gemini tool runtime:
  - `GET /api/gemini/tools`
  - `POST /api/gemini/tools/execute`
- frontend handling of:
  - Gemini tool declarations
  - Live `toolcall`
  - backend tool execution
  - tool response return
  - destructive `Yes / No` confirmation UI

Primary live-proven marketplace scope:

- `EBAY_FR`

Interpretation:

- `EBAY_FR` is production-proven
- additional marketplaces are code-supported where noted in backend setup, but not yet live-proven end-to-end

## What Is Implemented But Not Yet Production-Proven

The following should be treated as deployed or partially verified, but not yet production-proven:

- stable browser Gemini Live roundtrip under real user conditions
- live reliability of the first tool call after voice interaction
- browser-side operator workflow beyond manual smoke coverage
- account-specific onboarding readiness reliability after successful OAuth

Important distinction:

- backend lifecycle surface is proven
- live conversational reliability is not yet proven to the same standard

## Current Production Deployment

Current production deployment as of March 16, 2026:

- primary app URL: `https://live-agent-backend-44dyqtldla-ew.a.run.app`
- production traffic is served by `live-agent-backend`
- the backend now serves the built React app and all `/api`, `/auth`, and `/media` routes from the same origin
- `live-agent-web` is legacy-only and should not be used as the primary entry URL

Operational interpretation:

- there is no separate "third Cloud Run service" for the unified fix
- the fix was deployed as a new revision of `live-agent-backend`
- old backend revisions may remain listed in Cloud Run, but only the latest ready revision carries traffic

Current known issue:

- mobile cross-origin cookie loss is no longer the primary blocker on the unified deployment
- a separate account-specific onboarding failure still exists for some seller accounts after successful OAuth
- this failure currently appears during `GET /api/onboarding/status`, not during OAuth callback or session restore

## Native Gemini Capabilities We Already Use

Based on current Gemini docs and current repo behavior, we already use or can directly rely on:

- Live API tool calling
- backend-returned tool declarations for Gemini Live
- structured output support for non-live Gemini work
- native session resumption and context compression features for future live stability work

What we do **not** treat as native truth:

- required listing fields
- allowed listing condition values
- publish readiness
- whether a tool actually executed successfully

Those remain backend responsibilities.

## Current Ownership

- live transport:
  - `src/lib/genai-live-client.ts`
  - `src/hooks/use-live-api.ts`
- workspace UI and confirmation flow:
  - `src/components/listing-workspace/ListingWorkspace.tsx`
- Gemini runtime and adapters:
  - `server/gemini-tools/*`
- backend contracts:
  - `server/lib/tool-contract-schemas.js`
- eBay business logic:
  - `server/ebay/services/*`

Current model selection behavior:

- the frontend model is env-overridable through `REACT_APP_GEMINI_MODEL`
- product model choice should be treated as environment configuration, not a product behavior guarantee

## Next Stage

The next wave is not more backend eBay CRUD. The next wave is:

- `Agent Orchestration Wave 1`

Missing pieces:

- planner layer for `next question / next tool / draft patch`
- backend state machine that knows what is already known vs still required
- structured server-side tool audit logging
- visible tool execution trace in the workspace

## Evidence Sources

Current status in this doc is based only on:

- repo code
- automated tests already present in the repo
- curl-first live acceptance scripts
- verified production logs

Cross-reference docs:

- `docs/TEST_MATRIX.md`
- `docs/GEMINI_AGENT_ARCHITECTURE.md`
- `docs/AGENT_ORCHESTRATION_PLAN.md`
