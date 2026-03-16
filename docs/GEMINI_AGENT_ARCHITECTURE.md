# Gemini Agent Architecture

## Native Gemini Capabilities We Use

Gemini already provides native primitives that we should use directly instead of re-creating them:

- Live API tool calling for realtime conversation and tool invocation
- structured output for non-live planner-style calls
- session resumption and context compression for longer live sessions

Current repo mapping:

- live transport: `src/lib/genai-live-client.ts`
- live connection state: `src/hooks/use-live-api.ts`
- live workspace config and tool dispatch: `src/components/listing-workspace/ListingWorkspace.tsx`

Model selection note:

- model choice should be environment-driven
- the current frontend already supports overriding the model through `REACT_APP_GEMINI_MODEL`
- model names should not be treated as product behavior guarantees in documentation

## What Must Stay In Our Backend

The backend remains the source of truth for:

- eBay authority and all eBay API access
- canonical draft state
- seller onboarding and seller setup resolution
- validation and publish readiness
- destructive confirmation enforcement
- tool execution auditability

Live Gemini should not be treated as the source of truth for:

- required listing fields
- allowed condition values
- whether a tool actually executed
- whether a listing is publish-ready

## Current File Ownership

Current ownership in the repo is:

- live transport:
  - `src/lib/genai-live-client.ts`
  - `src/hooks/use-live-api.ts`
- workspace UI and confirmation UX:
  - `src/components/listing-workspace/ListingWorkspace.tsx`
- Gemini tool runtime and adapters:
  - `server/gemini-tools/*`
- backend tool contracts:
  - `server/lib/tool-contract-schemas.js`
- eBay business logic:
  - `server/ebay/services/*`

## What Is Missing

The current gap is not more low-level eBay integration. The gap is orchestration:

- planner
- state machine
- structured tool audit logging
- visible tool execution trace

These missing pieces are the reason live conversation can still:

- repeat questions
- invent values that should come only from backend enums or validation
- report tool progress more confidently than the backend can prove

The next implementation wave should add those layers without moving authority away from the backend.
