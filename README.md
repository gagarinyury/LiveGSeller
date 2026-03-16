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
