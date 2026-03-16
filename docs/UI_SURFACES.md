# UI Surfaces Map

This is the fast map for changing copy, layout, or styling in LiveGSeller.

## Product Journey

The public product flow is:

1. Auth gate
2. Seller onboarding
3. Connected live seller workspace

That order is enforced in the app shell and should stay intact.

## Frontend Screens

### 1. Auth Gate

Purpose:

- First screen for a clean browser session
- Brand and trust entry point before eBay OAuth
- Explains the camera, photo, and confirmation-led workflow

Files:

- `src/components/auth-gate/AuthGate.tsx`
- `src/components/auth-gate/auth-gate.scss`
- `src/App.tsx`

What lives here:

- Brand name and pitch
- Connect CTA
- Privacy link
- Trust text and auth error rendering
- Short explainer cards

### 2. Seller Onboarding

Purpose:

- Collect seller defaults and readiness before the live workspace opens

Files:

- `src/components/onboarding-screen/OnboardingScreen.tsx`
- `src/components/onboarding-screen/onboarding-screen.scss`
- `src/App.tsx`

What lives here:

- Marketplace and seller defaults
- Shipping and returns setup
- Readiness and onboarding errors
- Save / disconnect actions

### 3. Connected Seller Shell

Purpose:

- Main authenticated live app
- Wraps Gemini Live, preview, workspace, controls, and debug console access

Files:

- `src/App.tsx`
- `src/App.scss`

What lives here:

- Header and seller session badges
- Console toggle
- Single-flow content shell
- Connected-page spacing and visual rhythm

### 4. Camera / Preview Surface

Purpose:

- Seller’s visual intake area for the current listing session

Files:

- `src/App.tsx`
- `src/App.scss`

What lives here:

- Camera preview block
- Live intake copy
- Camera-ready and session status labels

### 5. Control Tray

Purpose:

- Main interaction controls for mic, camera, screen, upload, and connect/play

Files:

- `src/components/control-tray/ControlTray.tsx`
- `src/components/control-tray/control-tray.scss`

What lives here:

- Microphone
- Settings
- Screen share
- Video toggle
- Camera switch
- Take photo
- Upload photo
- Connect / play

Layout truth:

- The controls are part of the same page flow as the workspace
- They are not a separate product surface
- They should stay usable on phone widths first

### 6. Listing Workspace

Purpose:

- Main operational listing surface
- This is the seller-state UI, not just a decorative side panel

Files:

- `src/components/listing-workspace/ListingWorkspace.tsx`
- `src/components/listing-workspace/listing-workspace.scss`

What lives here:

- Review-ready state
- Compact draft summary
- Attached media
- Validation and missing fields
- Advanced diagnostics and tool payload sections

Default hierarchy:

- Visible by default:
  - review summary
  - draft summary
  - attached media
- Collapsed by default:
  - diagnostics
  - seller listings
  - latest tool payload

### 7. Side Panel / Debug Console

Purpose:

- Optional debugging surface, not part of the default product layout

Files:

- `src/components/side-panel/SidePanel.tsx`
- `src/components/side-panel/side-panel.scss`
- `src/components/logger/Logger.tsx`
- `src/components/logger/logger.scss`

What lives here:

- Conversation and tool logs
- Filters
- Manual text input
- Debug inspection of the live session

Behavior truth:

- Hidden by default
- Opened explicitly by the header toggle
- Overlay-only, never a permanent layout column

### 8. Settings Dialog

Purpose:

- Advanced live-model and response controls

Files:

- `src/components/settings-dialog/SettingsDialog.tsx`
- `src/components/settings-dialog/settings-dialog.scss`
- `src/components/settings-dialog/ResponseModalitySelector.tsx`
- `src/components/settings-dialog/VoiceSelector.tsx`

What lives here:

- Response modality
- Voice settings
- System instruction and tool declaration editing

## Backend-rendered HTML Pages

These are backend views, not React screens.

File:

- `server/views.js`

Functions:

- `renderHome`
- `renderPrivacy`
- `renderTerms`
- `renderAuthResult`

## Design Guidance

When changing the UI, preserve these truths:

- The product is phone-first, even on desktop
- The connected screen should feel like one listing flow, not two competing towers
- The control tray belongs to the listing flow
- Debug surfaces stay secondary
- Confirmation-led actions must remain visually distinct and trustworthy
