# LiveGSeller Documentation

This folder is the repository source of truth for product behavior, deployment, runtime architecture, and proof status.

## Start Here

- [README](../README.md)
- [Test Matrix](TEST_MATRIX.md)
- [Deployment and Operations](DEPLOYMENT.md)

## Product

- [UI Surfaces](UI_SURFACES.md)
- [Live eBay Plan](LIVE_EBAY_PLAN.md)

## Runtime and Agent Behavior

- [Gemini Agent Architecture](GEMINI_AGENT_ARCHITECTURE.md)
- [Agent Orchestration Plan](AGENT_ORCHESTRATION_PLAN.md)

## Operational Truths

- Production runs on the Cloud Run service `live-agent-backend`
- The backend serves the React app and backend routes from one origin
- Gemini Live is exposed to the model through a 5-tool public contract
- Destructive actions stay confirmation-gated
- The live CLI harness is the canonical non-browser acceptance gate

## Recommended Reading Order

1. [README](../README.md)
2. [UI Surfaces](UI_SURFACES.md)
3. [Test Matrix](TEST_MATRIX.md)
4. [Gemini Agent Architecture](GEMINI_AGENT_ARCHITECTURE.md)
5. [Deployment and Operations](DEPLOYMENT.md)
