# UI Surfaces Map

This file is the quick map for changing copy, layout, or styling later.

## Frontend Screens

### 1. Auth Gate

Purpose:

- First screen for a clean browser session
- Marketing / branded entry point before eBay OAuth
- Shows `Connect eBay`

Files:

- `src/components/auth-gate/AuthGate.tsx`
- `src/components/auth-gate/auth-gate.scss`
- `src/App.tsx`

What lives here:

- Hero headline and supporting copy
- CTA buttons
- Trust/privacy text
- Marketing cards under the hero
- Auth error message rendering

### 2. Live App Shell

Purpose:

- Main authenticated app shell after eBay OAuth + Gemini session bootstrap
- Wraps side panel, workspace, video area, and control tray

Files:

- `src/App.tsx`
- `src/App.scss`

What lives here:

- Auth/bootstrap flow
- Session badge and `Disconnect eBay` button
- Main authenticated layout
- Shared spacing around the live console

### 3. Listing Workspace

Purpose:

- Main content area inside the live app
- Current placeholder for the future listing draft/product workflow

Files:

- `src/components/listing-workspace/ListingWorkspace.tsx`
- `src/components/listing-workspace/listing-workspace.scss`

What lives here:

- Workspace hero
- Objective cards
- Tool roadmap list
- Draft JSON preview block

### 4. Side Panel / Logs

Purpose:

- Session logs, conversation logs, tool logs, settings entry points

Files:

- `src/components/side-panel/SidePanel.tsx`
- `src/components/side-panel/side-panel.scss`
- `src/components/logger/Logger.tsx`
- `src/components/logger/logger.scss`

What lives here:

- Conversation / Tool Use / All filters
- Log rendering
- Side navigation visual style

### 5. Control Tray

Purpose:

- Streaming controls, mic/camera/screen controls, connection toggle

Files:

- `src/components/control-tray/ControlTray.tsx`
- `src/components/control-tray/control-tray.scss`

What lives here:

- Start/stop streaming controls
- Device/media buttons
- Streaming state UI

### 6. Settings Dialog

Purpose:

- Response modality, voice, system instruction, function/tool config inputs

Files:

- `src/components/settings-dialog/SettingsDialog.tsx`
- `src/components/settings-dialog/settings-dialog.scss`
- `src/components/settings-dialog/ResponseModalitySelector.tsx`
- `src/components/settings-dialog/VoiceSelector.tsx`

What lives here:

- Text/audio response mode controls
- Voice configuration
- Prompt/system instruction editing

## Backend HTML Pages

These are plain backend-rendered pages, not React screens.

### 1. Backend Home

Purpose:

- Utility/status landing page for the backend service

File:

- `server/views.js`

Function:

- `renderHome`

### 2. Privacy Policy

Purpose:

- Policy page linked from auth gate and backend

File:

- `server/views.js`

Function:

- `renderPrivacy`

### 3. Terms of Service

Purpose:

- Terms page linked from backend / future product surfaces

File:

- `server/views.js`

Function:

- `renderTerms`

### 4. OAuth Result / Error Page

Purpose:

- Backend-rendered fallback/success/error page for OAuth callback outcomes

File:

- `server/views.js`

Function:

- `renderAuthResult`

## Backend Auth / Session Surfaces

These are not visual pages, but they define user-facing auth behavior.

Files:

- `server/index.js`
- `server/lib/session.js`
- `server/lib/token-vault.js`
- `server/config.js`

What changes here:

- Cookie/session policy
- OAuth start/callback flow
- Session-bound Gemini access
- Disconnect behavior

## Design Notes

If you want to redesign quickly later, the usual order is:

1. `AuthGate.tsx` + `auth-gate.scss`
2. `App.tsx` + `App.scss`
3. `ListingWorkspace.tsx` + `listing-workspace.scss`
4. `server/views.js` for backend policy/utility pages

Current branded user-facing screens:

- Auth gate
- Live app shell with session bar
- Listing workspace
- Backend home
- Privacy
- Terms
- OAuth result page
