# Deployment And Operations

## Current Production Shape

Production is a single-origin Cloud Run deployment:

- service name: `live-agent-backend`
- public URL: `https://live-agent-backend-44dyqtldla-ew.a.run.app`
- the same service serves:
  - `/`
  - `/api/*`
  - `/auth/*`
  - `/media/*`

Retired service:

- `live-agent-web`
- this service should stay deleted and should not be recreated for normal deploys

Important clarification:

- there is not a separate "third Cloud Run service"
- the unified deployment was rolled out as a new revision of `live-agent-backend`
- old backend revisions can remain in revision history without serving traffic

## Required Production Environment

The production backend must keep these origin settings aligned to the backend URL:

```env
FRONTEND_ORIGIN=https://live-agent-backend-44dyqtldla-ew.a.run.app
PUBLIC_BASE_URL=https://live-agent-backend-44dyqtldla-ew.a.run.app
```

Frontend production behavior now assumes same-origin:

- do not set `REACT_APP_BACKEND_URL` to a different host in production
- production frontend code resolves backend requests against `window.location.origin`

## Canonical Deploy Command

Deploy from the repo root:

```bash
gcloud run deploy live-agent-backend \
  --source . \
  --region europe-west1 \
  --update-env-vars FRONTEND_ORIGIN=https://live-agent-backend-44dyqtldla-ew.a.run.app,PUBLIC_BASE_URL=https://live-agent-backend-44dyqtldla-ew.a.run.app
```

Interpretation:

- the source root must be the repository root, not `cloudrun/backend`
- the frontend bundle must be built from the same repo and served by the backend
- this command updates the existing `live-agent-backend` service instead of creating a new service

## Recommended Release Checklist

Before deploy:

```bash
npm run test:server
CI=true npm test -- --runInBand
npm run build
```

After deploy:

1. Open `https://live-agent-backend-44dyqtldla-ew.a.run.app`
2. Confirm `/api/health` returns `200`
3. Confirm the app shell loads from `/`
4. Confirm eBay OAuth returns to the same `live-agent-backend` origin
5. Check recent `auth_audit_event` logs if login behavior looks suspicious

## Cloud Run Hygiene

Expected state:

- one active production service: `live-agent-backend`
- latest ready revision serves `100%` traffic

Safe cleanup rules:

- do delete retired services like `live-agent-web`
- do not delete old backend revisions just because they still appear in history
- Cloud Run revision history is normal and does not mean extra active apps are running

## Known Follow-Up

Current remaining auth-related issue:

- mobile cross-origin cookie loss was fixed by moving to one origin
- a separate seller-account-specific failure still exists for some accounts after successful OAuth
- current observed failure point: `GET /api/onboarding/status`
- this needs future investigation and should remain on the backlog
