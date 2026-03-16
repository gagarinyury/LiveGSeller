# Agent Orchestration Wave 1

## Summary

Build a backend-owned orchestration layer above the existing Gemini tool runtime so the live assistant asks only needed questions, proposes only valid draft changes, and exposes backend-confirmed execution state in the UI.

Locked decisions:

- Live Gemini remains the conversational interface only.
- A second, non-live structured planner model is introduced for `next step / draft patch / next question`.
- Backend validation remains authoritative.
- Every tool execution gets structured server-side audit logging.
- The UI shows a backend-confirmed tool trace.
- The planner may suggest tool intents, but backend decides actual execution.
- Planner model selection should be environment-driven, not hardcoded as product behavior.

## Required Modules

Add these modules in the next implementation wave:

- `server/lib/agent-contract-schemas.js`
- `server/agent/context-builder.js`
- `server/agent/state-machine.js`
- `server/agent/planner.js`
- `server/lib/tool-audit-log.js`
- `src/hooks/use-agent-orchestrator.ts`
- `src/components/tool-trace/ToolTrace.tsx`

## Responsibilities

### Backend planner and state

- `agent-contract-schemas.js`
  - Zod contracts for planner input/output
- `context-builder.js`
  - assemble planner input from draft, validation, media, category, pricing, and prior tool results
- `state-machine.js`
  - determine what is known, what is missing, and what must never be asked again
- `planner.js`
  - call a non-live Gemini model with structured output
  - return only:
    - proposed `draftPatch`
    - proposed `nextQuestion`
    - proposed `toolIntent`

### Backend audit

- `tool-audit-log.js`
  - record tool requested
  - confirmation required
  - confirmation accepted or rejected
  - executed
  - failed
  - cancelled

### Frontend orchestration and trace

- `use-agent-orchestrator.ts`
  - combine live transcript events, planner calls, and tool execution state
- `ToolTrace.tsx`
  - show backend-confirmed execution history and current pending action

## Required Behavioral Changes

- The live model no longer decides by itself what to ask next.
- Required specifics come from backend category/specifics and validation state.
- Condition values come only from backend-supported canonical values.
- Price suggestions come from backend pricing tools, not model guesswork.
- Tool execution claims in the UI must be backed by runtime/audit evidence.

## Acceptance Criteria

The wave is complete when:

- the planner returns schema-valid outputs only
- the state machine prevents repeated or already-satisfied questions
- every tool execution has a structured audit record
- the UI exposes a tool trace with backend-confirmed status
- destructive tool flows remain confirmation-gated
- the live agent asks only for fields that are still genuinely missing
