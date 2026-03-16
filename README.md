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
