# eBay Gemini

AI-assisted eBay seller workspace built on Gemini Live, backend-owned eBay OAuth, seller-scoped drafts, media upload, and publish tooling.

The project now runs in production as a single-origin Cloud Run deployment:

- primary production URL: `https://live-agent-backend-44dyqtldla-ew.a.run.app`
- production service: `live-agent-backend`
- the backend serves the React app, `/api`, `/auth`, and `/media` from the same origin
- the old `live-agent-web` service is retired and must not be used for new deploys

## Docs

- [Documentation Index](/Users/yurygagarin/code/EbayGemini/docs/README.md)
- [Deployment And Operations](/Users/yurygagarin/code/EbayGemini/docs/DEPLOYMENT.md)
- [Live eBay Plan](/Users/yurygagarin/code/EbayGemini/docs/LIVE_EBAY_PLAN.md)
- [Test Matrix](/Users/yurygagarin/code/EbayGemini/docs/TEST_MATRIX.md)
- [UI Surfaces](/Users/yurygagarin/code/EbayGemini/docs/UI_SURFACES.md)
- [Gemini Agent Architecture](/Users/yurygagarin/code/EbayGemini/docs/GEMINI_AGENT_ARCHITECTURE.md)
- [Agent Orchestration Plan](/Users/yurygagarin/code/EbayGemini/docs/AGENT_ORCHESTRATION_PLAN.md)

## Local Development

Install dependencies:

```bash
npm install
```

Run the frontend dev server:

```bash
npm start
```

Run the backend locally:

```bash
npm run backend:dev
```

Build the production frontend bundle:

```bash
npm run build
```

Run server tests:

```bash
npm run test:server
```

Run frontend tests:

```bash
CI=true npm test -- --runInBand
```

## Production Notes

- deploy only `live-agent-backend` from the repo root
- do not deploy a separate frontend service
- do not point `REACT_APP_BACKEND_URL` at a different origin in production
- known future work: investigate account-specific onboarding failures that happen after successful OAuth on some seller accounts

## Verified Gemini Model IDs

These model ids were verified against the live `GET /v1beta/models` API using the project's Gemini API key on `2026-03-16`. Use these exact ids instead of inventing names.

Recommended defaults for this app:

- live voice model:
  - `models/gemini-2.5-flash-native-audio-latest`
- planner model:
  - `models/gemini-3.1-flash-lite-preview`
- stable planner fallback:
  - `models/gemini-2.5-flash-lite`

Other verified available Gemini ids relevant to this project:

- `models/gemini-2.5-flash`
- `models/gemini-2.5-pro`
- `models/gemini-2.5-flash-lite`
- `models/gemini-3-flash-preview`
- `models/gemini-3.1-pro-preview`
- `models/gemini-3.1-pro-preview-customtools`
- `models/gemini-3.1-flash-lite-preview`
- `models/gemini-2.5-flash-native-audio-latest`
- `models/gemini-2.5-flash-native-audio-preview-09-2025`
- `models/gemini-2.5-flash-native-audio-preview-12-2025`

Operational rule:

- do not guess model names like `gemini-3.1-flash-lite`
- check the live models endpoint first or use the exact ids listed above
- if live sessions become unstable, treat the live model and ephemeral session path as first suspects before blaming eBay tools

## Logging And Debugging

Production logging now lives on the unified backend service:

- service: `live-agent-backend`
- primary URL: `https://live-agent-backend-44dyqtldla-ew.a.run.app`
- Cloud Run revision logs include both:
  - request/access logs for `/`, `/static/*`, `/api/*`, `/auth/*`, `/media/*`
  - structured JSON audit logs emitted by the backend

Important logging rule:

- `auth_audit_event` and `agent_audit_event` are emitted as structured JSON
- in Cloud Logging, search them via `jsonPayload.kind`, not `textPayload`

What to look at:

- request logs:
  - `resource.type="cloud_run_revision"`
  - `resource.labels.service_name="live-agent-backend"`
  - `logName="projects/<project>/logs/run.googleapis.com%2Frequests"`
- auth audit logs:
  - `jsonPayload.kind="auth_audit_event"`
- agent/tool audit logs:
  - `jsonPayload.kind="agent_audit_event"`

Current backend logging ownership:

- auth flow trace:
  - `/Users/yurygagarin/code/EbayGemini/server/lib/auth-audit-log.js`
  - `/Users/yurygagarin/code/EbayGemini/server/auth-flow.js`
- tool and planner trace:
  - `/Users/yurygagarin/code/EbayGemini/server/lib/tool-audit-log.js`
  - `/Users/yurygagarin/code/EbayGemini/server/gemini-tools/runtime.js`
  - `/Users/yurygagarin/code/EbayGemini/server/routes/agent.js`
- client-side transient logs:
  - `/Users/yurygagarin/code/EbayGemini/src/lib/store-logger.ts`

Operational interpretation:

- if OAuth looks broken, inspect `auth_audit_event` first
- if the assistant claims a tool ran, verify it in `agent_audit_event`
- if login succeeded but the app still fails to load, inspect request logs for `/api/onboarding/status`
- the current known post-OAuth failure point is account-specific onboarding/bootstrap, not the old split-origin cookie loss

## Live Agent Publish Runbook

Use this runbook when the goal is to prove that the live agent itself can complete the seller loop through the deployed stack, without falling back to direct backend business calls.

Scope:

- use one persistent live session only
- do not restart the page or the CLI harness between turns unless the live session closes
- do not switch to direct `/api/tools/*` calls mid-run unless the goal changes from live-agent validation to backend debugging

Recommended harness:

- local CLI harness: [scripts/live-cli.js](/Users/yurygagarin/code/EbayGemini/scripts/live-cli.js)
- command:

```bash
APP_SESSION_SECRET=... \
node /Users/yurygagarin/code/EbayGemini/scripts/live-cli.js \
  --session-id <connected-session-id> \
  --interactive
```

Photo-driven frontend-equivalent harness:

- the CLI now mirrors the frontend upload flow:
  - uploads local files through `POST /api/media/listing-photos`
  - waits for the live agent to create or continue a draft
  - auto-attaches uploaded assets through `POST /api/tools/attach-media-to-draft`
- command:

```bash
APP_SESSION_SECRET=... \
npm run live:cli -- \
  --session-id <connected-session-id> \
  --interactive \
  --photo-dir /absolute/path/to/photo-folder
```

Acceptance gate:

- the canonical proof command is now scenario-driven
- successful proof runs must exit `0` and emit a JSON summary
- any session that narrates tool use without matching backend audit events counts as a failed proof run

Primary proof commands:

```bash
APP_SESSION_SECRET=... \
npm run live:cli -- \
  --session-id <connected-session-id> \
  --scenario publish-flow \
  --photo-dir /absolute/path/to/photo-folder \
  --summary-file /tmp/publish-flow.json
```

```bash
APP_SESSION_SECRET=... \
npm run live:cli -- \
  --session-id <connected-session-id> \
  --scenario full-seller-loop \
  --photo-dir /absolute/path/to/photo-folder \
  --summary-file /tmp/full-seller-loop.json
```

Other supported proof scenarios:

- `revise-flow`
- `end-flow`
- `publish-flow --draft-id <draftId>` for draft continuation
- `--dry-run` to validate scenario inputs without opening a live session

Important notes:

- use a native-audio live model with normal audio mode; `--text-response` is not reliable with `models/gemini-2.5-flash-native-audio-latest`
- for a confirmation-only turn, use:

```bash
APP_SESSION_SECRET=... \
npm run live:cli -- \
  --session-id <connected-session-id> \
  --auto-confirm \
  --prompt 'Continue draft <draftId>. The draft is already ready and the user explicitly confirms publication. Call confirm_publish_listing with draftId <draftId> and confirmed true now.'
```

Current live-agent contract:

- the live model should only call:
  - `start_or_continue_listing`
  - `submit_listing_facts`
  - `request_publish_review`
  - `apply_listing_edit`
  - `confirm_publish_listing`
- low-level tools such as draft update, validation, publish, media attach, category lookup, and required specifics stay backend-internal

Minimal publish script:

1. Start with an explicit draft-creation intent.
   Example:
   `I want to sell an Apple iPhone 15 Pro. Create the draft.`
2. Immediately provide all core facts in one turn.
   Example:
   `Brand Apple. Model iPhone 15 Pro. Color Silver. Storage capacity 256GB. Price 500 euros. Condition used excellent. Battery health 85 percent. Include that a screen protector is included and there is no warranty.`
3. If the agent asks for photos, reply with a direct instruction to use the available photos for the draft.
4. If the agent asks follow-up questions, answer only the concrete missing field it asked for.
5. Ask for review explicitly:
   `Show me the publish review.`
6. If review is ready, ask for publish:
   `Publish it.`

What success looks like:

- backend logs show real high-level tool calls, not just spoken narration
- the live session reaches review state with `reviewReady=true`
- the agent says:
  `Your draft is ready. You can publish it or edit it.`
- publish completes through `confirm_publish_listing`
- `full-seller-loop` also proves:
  - revise through `apply_listing_edit` + `confirm_publish_listing`
  - end through `apply_listing_edit` + `confirm_publish_listing`
  - backend listing inspection matches the live-agent result

What does not count as success:

- the model only says it is creating a draft, but there is no `live_tool_call_received`
- the session closes before any backend tool call
- publish succeeds only because a human bypassed the live agent with direct `/api/tools/*` requests

Known live-agent blockers as of 2026-03-16:

- category `9355` on `EBAY_FR` requires these item specifics at publish time:
  - `Marque`
  - `Modèle`
  - `Couleur`
  - `Capacité de stockage`
- live-session reliability is still the main source of failed proof runs; the harness retries only once if the session dies before the first tool call
- backend validation can still report `ready` too early if required category specifics are not fed into validation
- some live sessions still close before the first tool call with reasons like:
  - `Operation is not implemented, or supported, or enabled.`
  - `Internal error occurred.`

Operational rule during live testing:

- trust backend audit, not model narration
- if the model claims it used a tool, confirm it in `agent_audit_event`
- if the live session dies before any tool call, treat that as a live-session failure, not a backend publish failure
