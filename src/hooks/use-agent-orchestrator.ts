import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BACKEND_URL } from "../lib/app-config";
import { GenAILiveClient } from "../lib/genai-live-client";

export const BACKEND_PLANNER_PREFIX = "[BACKEND_PLANNER]";

export type AuditTraceEvent = {
  eventId: string;
  traceId: string;
  sessionId: string;
  sellerKey: string;
  draftId?: string | null;
  functionCallId?: string | null;
  toolName?: string | null;
  eventType: string;
  status: string;
  source: string;
  payload?: any;
  error?: {
    code: string;
    message: string;
    details?: any;
  } | null;
  timestamp: string;
};

export type PlannerSummary = {
  draftId?: string | null;
  knownFacts?: {
    title?: string | null;
    categoryId?: string | null;
    condition?: string | null;
    price?: number | null;
    description?: string | null;
    itemSpecificKeys?: string[];
    photoCount?: number;
  };
  validation?: {
    valid?: boolean;
    recommendedStatus?: string;
    missingFields?: string[];
    missingAspectNames?: string[];
    warnings?: string[];
  };
  requiredAspectNames?: string[];
  allowedConditionValues?: string[];
  allowedNextTools?: string[];
  sellerReadiness?: {
    connected?: boolean;
    completed?: boolean;
    hasMerchantLocation?: boolean;
    hasPaymentPolicy?: boolean;
    hasReturnPolicy?: boolean;
    hasFulfillmentPolicy?: boolean;
  };
};

export type PlannerOutput = {
  draftPatch?: Record<string, unknown>;
  nextQuestion?: string | null;
  toolIntent?: {
    toolName: string;
    args: Record<string, unknown>;
  } | null;
  reasonSummary?: string;
  doneForNow?: boolean;
};

type UseAgentOrchestratorInput = {
  client: GenAILiveClient;
  currentDraftId?: string | null;
  latestToolName?: string | null;
  latestToolResult?: any;
};

function extractLatestUserText(message: unknown): string | null {
  if (!message || typeof message !== "object" || !("turns" in (message as any))) {
    return null;
  }
  const turns = Array.isArray((message as any).turns) ? (message as any).turns : [];
  const texts = turns
    .map((part: any) => (typeof part?.text === "string" ? part.text.trim() : ""))
    .filter(
      (value: string) => value && !value.startsWith(BACKEND_PLANNER_PREFIX)
    );
  return texts.at(-1) || null;
}

export function useAgentOrchestrator({
  client,
  currentDraftId,
  latestToolName,
  latestToolResult,
}: UseAgentOrchestratorInput) {
  const [traceId, setTraceId] = useState<string | null>(null);
  const [traceEvents, setTraceEvents] = useState<AuditTraceEvent[]>([]);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [plannerSummary, setPlannerSummary] = useState<PlannerSummary | null>(null);
  const [plannerOutput, setPlannerOutput] = useState<PlannerOutput | null>(null);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [latestUserMessage, setLatestUserMessage] = useState<string | null>(null);

  const traceIdRef = useRef<string | null>(null);
  const lastPlannerFingerprintRef = useRef<string | null>(null);
  const latestUserMessageRef = useRef<string | null>(null);

  useEffect(() => {
    traceIdRef.current = traceId;
  }, [traceId]);

  useEffect(() => {
    latestUserMessageRef.current = latestUserMessage;
  }, [latestUserMessage]);

  const refreshTrace = useCallback(async (nextTraceId?: string | null) => {
    try {
      const activeTraceId = nextTraceId || traceIdRef.current;
      const query = new URLSearchParams();
      if (activeTraceId) {
        query.set("traceId", activeTraceId);
      }
      query.set("limit", "100");
      const response = await fetch(
        `${BACKEND_URL}/api/agent/trace?${query.toString()}`,
        {
          credentials: "include",
          cache: "no-store",
        }
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          payload.message ||
            `Agent trace request failed with status ${response.status}`
        );
      }
      setTraceEvents(Array.isArray(payload.items) ? payload.items : []);
      setTraceError(null);
    } catch (error) {
      setTraceError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const observeTrace = useCallback(
    async (nextTraceId?: string | null) => {
      if (nextTraceId && nextTraceId !== traceIdRef.current) {
        setTraceId(nextTraceId);
      }
      await refreshTrace(nextTraceId || traceIdRef.current);
    },
    [refreshTrace]
  );

  const recordLiveEvent = useCallback(
    async (event: {
      eventType: string;
      functionCallId?: string | null;
      toolName?: string | null;
      draftId?: string | null;
      payload?: any;
      error?: any;
      traceId?: string | null;
    }) => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/agent/live-event`, {
          method: "POST",
          credentials: "include",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify(event),
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(
            payload.message ||
              `Agent live event failed with status ${response.status}`
          );
        }
        if (payload.traceId) {
          await observeTrace(payload.traceId);
        }
      } catch (error) {
        setTraceError(error instanceof Error ? error.message : String(error));
      }
    },
    [observeTrace]
  );

  const requestPlanNextStep = useCallback(
    async (input: {
      latestUserMessage?: string;
      latestModelMessage?: string;
      recentToolName?: string;
      recentToolResult?: any;
    }) => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/agent/plan-next-step`, {
          method: "POST",
          credentials: "include",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            traceId: traceIdRef.current,
            draftId: currentDraftId || undefined,
            latestUserMessage:
              input.latestUserMessage || latestUserMessageRef.current || undefined,
            latestModelMessage: input.latestModelMessage,
            recentToolName: input.recentToolName,
            recentToolResult: input.recentToolResult,
          }),
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(
            payload.message ||
              `Agent planner request failed with status ${response.status}`
          );
        }
        if (payload.traceId) {
          setTraceId(payload.traceId);
          await refreshTrace(payload.traceId);
        }
        setPlannerSummary(payload.summary || null);
        setPlannerOutput(payload.planner || null);
        setPlannerError(null);
      } catch (error) {
        setPlannerError(error instanceof Error ? error.message : String(error));
      }
    },
    [currentDraftId, refreshTrace]
  );

  useEffect(() => {
    const onOpen = () => {
      void recordLiveEvent({
        eventType: "live_session_started",
        draftId: currentDraftId || null,
      });
    };
    const onClose = (event: CloseEvent) => {
      void recordLiveEvent({
        eventType: "live_session_closed",
        draftId: currentDraftId || null,
        traceId: traceIdRef.current,
        payload: {
          reason: event.reason || null,
        },
      });
    };
    const onToolCall = (toolCall: any) => {
      const functionCalls = Array.isArray(toolCall?.functionCalls)
        ? toolCall.functionCalls
        : [];
      for (const functionCall of functionCalls) {
        const candidateUserText =
          typeof functionCall?.args?.title === "string"
            ? functionCall.args.title.trim()
            : typeof functionCall?.args?.query === "string"
              ? functionCall.args.query.trim()
              : null;
        if (candidateUserText) {
          setLatestUserMessage(candidateUserText);
        }
        void recordLiveEvent({
          eventType: "live_tool_call_received",
          functionCallId: functionCall.id || null,
          toolName: functionCall.name || null,
          draftId: currentDraftId || null,
          traceId: traceIdRef.current,
          payload: {
            args:
              functionCall.args && typeof functionCall.args === "object"
                ? functionCall.args
                : {},
          },
        });
        if (candidateUserText) {
          void requestPlanNextStep({
            latestUserMessage: candidateUserText,
            recentToolName:
              typeof functionCall.name === "string" ? functionCall.name : undefined,
            recentToolResult:
              functionCall.args && typeof functionCall.args === "object"
                ? functionCall.args
                : undefined,
          });
        }
      }
    };
    const onLog = (log: { type: string; message: unknown }) => {
      if (log.type !== "client.send") {
        return;
      }
      const latestUserMessage = extractLatestUserText(log.message);
      if (!latestUserMessage) {
        return;
      }
      setLatestUserMessage(latestUserMessage);
      void requestPlanNextStep({
        latestUserMessage,
      });
    };

    client.on("open", onOpen);
    client.on("close", onClose);
    client.on("toolcall", onToolCall);
    client.on("log", onLog as any);

    return () => {
      client.off("open", onOpen);
      client.off("close", onClose);
      client.off("toolcall", onToolCall);
      client.off("log", onLog as any);
    };
  }, [client, currentDraftId, recordLiveEvent, requestPlanNextStep]);

  useEffect(() => {
    if (!latestToolName) {
      return;
    }
    const fingerprint = JSON.stringify({
      draftId: currentDraftId || null,
      latestToolName,
      latestToolResult,
    });
    if (fingerprint === lastPlannerFingerprintRef.current) {
      return;
    }
    lastPlannerFingerprintRef.current = fingerprint;
    void requestPlanNextStep({
      recentToolName: latestToolName,
      recentToolResult: latestToolResult,
    });
  }, [currentDraftId, latestToolName, latestToolResult, requestPlanNextStep]);

  return useMemo(
    () => ({
      observeTrace,
      plannerError,
      plannerOutput,
      plannerSummary,
      recordLiveEvent,
      requestPlanNextStep,
      traceError,
      traceEvents,
      traceId,
      latestUserMessage,
    }),
    [
      observeTrace,
      plannerError,
      plannerOutput,
      plannerSummary,
      recordLiveEvent,
      requestPlanNextStep,
      traceError,
      traceEvents,
      traceId,
      latestUserMessage,
    ]
  );
}
