# LiveGSeller

![LiveGSeller banner](docs/assets/livegseller-banner.svg)

<p align="center">
  LiveGSeller turns your camera, voice, and photos into ready-to-publish eBay listings.
</p>

<p align="center">
  <a href="https://live-agent-backend-44dyqtldla-ew.a.run.app">Try the live app</a>
  ·
  <a href="docs/README.md">Docs</a>
  ·
  <a href="https://github.com/gagarinyury/LiveGSeller">GitHub</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Google-Gemini%20Live%20API-8E75FF?style=for-the-badge" alt="Gemini Live API" />
  <img src="https://img.shields.io/badge/Google%20Cloud-Run-4285F4?style=for-the-badge" alt="Cloud Run" />
  <img src="https://img.shields.io/badge/Google%20Cloud-Firestore-FFB300?style=for-the-badge" alt="Firestore" />
  <img src="https://img.shields.io/badge/Google%20Cloud-Storage-34A853?style=for-the-badge" alt="Cloud Storage" />
  <img src="https://img.shields.io/badge/React-TypeScript-149ECA?style=for-the-badge" alt="React TypeScript" />
</p>

## What It Is

LiveGSeller is a Gemini Live powered seller workspace for eBay. A seller can talk to the agent, show the item on camera, upload photos from the device, review the generated draft, and confirm publish, revise, or end-listing actions through a backend-confirmed workflow.

The product is built around one principle: the model can guide the conversation, but the backend stays authoritative for seller state, draft state, eBay actions, and confirmation-gated side effects.

## Why It Matters

- Listing an item on eBay is slow because sellers have to juggle photos, specifics, pricing, condition, and final publish checks.
- LiveGSeller collapses that into one flow: show the item, speak the facts, attach images, review the draft, and publish.
- The app is designed for real-world seller safety, so destructive actions do not run just because the model says they did.

## What You Can Do

- Start a live listing session with Gemini Live
- Capture photos from the camera or upload existing photos from the device
- Build and update seller-scoped listing drafts
- Run backend validation against category and item specifics requirements
- Request a publish review before side effects
- Publish, revise, and end listings through confirmation-gated tools
- Inspect live tool traces and seller state through the debug console

## Demo Flow

1. Connect eBay and complete seller onboarding.
2. Open the live workspace.
3. Show the item on camera or upload photos from the device.
4. Speak facts like brand, model, condition, color, and price.
5. Let the agent build the draft and request review.
6. Confirm publish when the backend says the draft is ready.
7. Later, use the same agent surface to revise or end the listing.

## Architecture

```mermaid
flowchart TD
    A["Seller on web app"] --> B["React + TypeScript UI"]
    B --> C["Gemini Live session"]
    B --> D["Node.js + Express backend"]
    D --> E["High-level tool runtime"]
    E --> F["Draft state + confirmation logic"]
    F --> G["eBay Sell APIs"]
    D --> H["Google Cloud Firestore"]
    D --> I["Google Cloud Storage"]
    B --> J["Camera, mic, screen, photo upload"]
```

## Built With

- TypeScript
- React
- Node.js
- Express
- Google Gemini Live API
- Google GenAI SDK
- Google Cloud Run
- Google Cloud Firestore
- Google Cloud Storage
- Web Audio API
- MediaDevices API
- Screen Capture API
- Sass
- eBay Sell API

## Public Product Surfaces

- Auth gate and seller connect flow
- Seller onboarding flow
- Single-flow live seller workspace
- Photo capture and local photo upload
- Compact draft summary and review state
- Debug console drawer for tool traces and manual inspection

See:

- [Documentation index](docs/README.md)
- [UI surfaces map](docs/UI_SURFACES.md)
- [Test matrix](docs/TEST_MATRIX.md)

## Local Development

Install dependencies:

```bash
npm install
```

Run the React app:

```bash
npm start
```

Run the backend:

```bash
npm run backend:dev
```

Run server tests:

```bash
npm run test:server
```

Run frontend tests:

```bash
CI=true npm test -- --runInBand
```

Build the production bundle:

```bash
npm run build
```

## Reproducible Testing

Judges can verify the project at two levels.

### 1. Fast automated verification

This proves the repo installs, tests, and builds cleanly.

```bash
npm install
npm run test:server
CI=true npm test -- --runInBand
npm run build
```

Expected result:

- server tests pass
- frontend tests pass
- production build completes successfully

### 2. Live agent proof flow

This proves the actual Gemini Live seller loop on the deployed stack.

Requirements:

- a connected seller session
- valid backend environment variables
- `APP_SESSION_SECRET` available locally

Run the CLI proof harness:

```bash
APP_SESSION_SECRET=... \
npm run live:cli -- \
  --session-id <connected-session-id> \
  --scenario full-seller-loop \
  --photo-dir /absolute/path/to/photo-folder \
  --summary-file /tmp/full-seller-loop.json
```

Expected result:

- the command exits with status `0`
- `/tmp/full-seller-loop.json` is created
- the summary includes a real `draftId`, `offerId`, and `listingId`
- the run proves `create -> review -> publish -> revise -> end`
- backend audit traces confirm tool execution, not just model narration

For deeper proof details and scenario coverage, see [docs/TEST_MATRIX.md](docs/TEST_MATRIX.md).

## Production

- Live app: [https://live-agent-backend-44dyqtldla-ew.a.run.app](https://live-agent-backend-44dyqtldla-ew.a.run.app)
- Cloud Run service: `live-agent-backend`
- The backend serves the React app, `/api`, `/auth`, and `/media` from the same origin

## Proof Status

What has been proven on the deployed stack:

- Real live-agent draft creation
- Real photo upload and attach flow
- Backend-confirmed publish review
- Real publish through the live-agent tool surface
- CLI-proven full seller loop through publish, revise, and end-listing

For current proof details, see [docs/TEST_MATRIX.md](docs/TEST_MATRIX.md).

## Docs

- [Documentation index](docs/README.md)
- [Deployment and operations](docs/DEPLOYMENT.md)
- [Gemini agent architecture](docs/GEMINI_AGENT_ARCHITECTURE.md)
- [Live eBay plan](docs/LIVE_EBAY_PLAN.md)
- [Agent orchestration plan](docs/AGENT_ORCHESTRATION_PLAN.md)

## Notes

- Secrets are not committed. Local env files are ignored, and `.env.example` is the only env-style file tracked in git.
- The current public brand is `LiveGSeller`. Some internal service and package names remain technical on purpose.
