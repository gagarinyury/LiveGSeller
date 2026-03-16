# Documentation Index

Use this folder as the source of truth for product status, deployment, and operational notes.

## Core

- [Deployment And Operations](/Users/yurygagarin/code/EbayGemini/docs/DEPLOYMENT.md)
- [Live eBay Plan](/Users/yurygagarin/code/EbayGemini/docs/LIVE_EBAY_PLAN.md)
- [Test Matrix](/Users/yurygagarin/code/EbayGemini/docs/TEST_MATRIX.md)

## Product / UI

- [UI Surfaces](/Users/yurygagarin/code/EbayGemini/docs/UI_SURFACES.md)

## Agent / Runtime

- [Gemini Agent Architecture](/Users/yurygagarin/code/EbayGemini/docs/GEMINI_AGENT_ARCHITECTURE.md)
- [Agent Orchestration Plan](/Users/yurygagarin/code/EbayGemini/docs/AGENT_ORCHESTRATION_PLAN.md)

## Operational Truths

- production runs on `live-agent-backend`
- the backend serves both the React app and backend routes from one origin
- `live-agent-web` is retired and should stay deleted
- old backend revisions may remain visible in Cloud Run history; that is normal and does not mean multiple active services exist
- unresolved auth future-work is now account-specific onboarding/readiness after successful OAuth, not the old mobile cross-origin cookie loss
