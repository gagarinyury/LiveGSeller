import { memo } from "react";
import {
  AuditTraceEvent,
  PlannerOutput,
  PlannerSummary,
} from "../../hooks/use-agent-orchestrator";
import "./tool-trace.scss";

type ToolTraceProps = {
  traceId?: string | null;
  traceEvents: AuditTraceEvent[];
  plannerSummary?: PlannerSummary | null;
  plannerOutput?: PlannerOutput | null;
  traceError?: string | null;
  plannerError?: string | null;
};

function formatTimestamp(timestamp: string) {
  try {
    return new Date(timestamp).toLocaleTimeString();
  } catch (_error) {
    return timestamp;
  }
}

function ToolTraceComponent({
  traceId,
  traceEvents,
  plannerSummary,
  plannerOutput,
  traceError,
  plannerError,
}: ToolTraceProps) {
  return (
    <article className="listing-card listing-card--wide">
      <h2>Agent Trace</h2>
      <ul>
        <li>Trace: {traceId || "waiting"}</li>
        <li>Planner next question: {plannerOutput?.nextQuestion || "none"}</li>
        <li>Planner tool intent: {plannerOutput?.toolIntent?.toolName || "none"}</li>
        <li>
          Missing fields:{" "}
          {plannerSummary?.validation?.missingFields?.length
            ? plannerSummary.validation.missingFields.join(", ")
            : "none"}
        </li>
      </ul>
      {traceError ? (
        <p className="tool-trace__error">Trace error: {traceError}</p>
      ) : null}
      {plannerError ? (
        <p className="tool-trace__error">Planner error: {plannerError}</p>
      ) : null}
      {traceEvents.length > 0 ? (
        <div className="tool-trace__events">
          {traceEvents.map((event) => (
            <article className="tool-trace__event" key={event.eventId}>
              <div className="tool-trace__event-meta">
                <span>{formatTimestamp(event.timestamp)}</span>
                <strong>{event.eventType}</strong>
                <span>{event.status}</span>
                <span>{event.source}</span>
                {event.toolName ? <span>{event.toolName}</span> : null}
              </div>
              {event.error ? (
                <p className="tool-trace__error">
                  {event.error.code}: {event.error.message}
                </p>
              ) : null}
              {event.payload ? (
                <pre>{JSON.stringify(event.payload, null, 2)}</pre>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <p className="listing-workspace__muted">
          Backend-confirmed trace events will appear here.
        </p>
      )}
    </article>
  );
}

export default memo(ToolTraceComponent);
