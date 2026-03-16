import {
  FunctionCall,
  FunctionDeclaration,
  LiveClientToolResponse,
  LiveServerToolCall,
  LiveServerToolCallCancellation,
  Modality,
  Tool,
} from "@google/genai";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveAPIContext } from "../../contexts/LiveAPIContext";
import { BACKEND_URL } from "../../lib/app-config";
import ToolTrace from "../tool-trace/ToolTrace";
import {
  BACKEND_PLANNER_PREFIX,
  useAgentOrchestrator,
} from "../../hooks/use-agent-orchestrator";
import "./listing-workspace.scss";
import { UploadedMediaAsset } from "../../App";

type GeminiToolsPayload = {
  ok?: boolean;
  tools?: Tool[];
  destructiveToolNames?: string[];
  message?: string;
};

type GeminiToolExecutionSuccess = {
  ok: true;
  toolName: string;
  traceId?: string;
  result: any;
};

type GeminiToolExecutionError = {
  ok: false;
  code: string;
  message: string;
  traceId?: string;
  details?: any;
};

type PendingConfirmation = {
  origin: "toolcall" | "manual";
  functionCallId?: string | null;
  toolName: string;
  args: Record<string, unknown>;
  confirmationToken: string;
  summary: {
    title?: string;
    summary?: string;
    args?: Record<string, unknown>;
  } | null;
};

type WorkspaceDraft = {
  draftId?: string | null;
  title?: string;
  status?: string;
  price?: number | null;
  photos?: string[];
  itemSpecifics?: Record<string, unknown>;
  description?: string;
  categoryId?: string | null;
  condition?: string | null;
};

type WorkspaceValidation = {
  valid?: boolean;
  recommendedStatus?: string;
  missingFields?: string[];
  missingAspectNames?: string[];
  warnings?: string[];
};

type ListingItem = {
  offerId: string;
  listingId?: string | null;
  title: string;
  status?: string | null;
  price?: string | null;
  currency?: string | null;
};

type ToolResponseOutcome =
  | { kind: "success"; traceId?: string | null; result: any }
  | {
      kind: "confirmation_required";
      traceId?: string | null;
      confirmationToken: string;
      summary: PendingConfirmation["summary"];
    }
  | { kind: "error"; traceId?: string | null; error: GeminiToolExecutionError };

const SYSTEM_INSTRUCTION = `You are a live eBay listing assistant. Backend tools and backend planning are authoritative. Use only these high-level tools: start_or_continue_listing, submit_listing_facts, request_publish_review, apply_listing_edit, and confirm_publish_listing. Do not try to manage low-level draft lifecycle yourself. After the user starts a listing, act aggressively by using the high-level tools so the backend can normalize facts, run safe actions, and ask only for genuinely missing information. When you already know listing facts, prefer sending them through submit_listing_facts immediately. factsText may be plain text, and if you already know structured fields you may include them in facts, such as title, description, categoryId, condition, price, and itemSpecifics. For apply_listing_edit, always send the edit in the editText field. Never use editFacts. For request_publish_review and confirm_publish_listing, always include draftId when known. Never send an empty tool call if you already know the intent or facts. Never claim that a tool was used, a draft was created, a review is ready, or a listing was published unless that result has already been confirmed by a backend tool response in this conversation turn and is visible in the UI state. Do not narrate planned tool usage as if it already happened. When the UI says the draft is ready, tell the user exactly: "Your draft is ready. You can publish it or edit it." Never assume a publish completed until the on-screen confirmation flow succeeds. If the listing is already published and the user wants to change it, call apply_listing_edit directly. Do not call start_or_continue_listing for published listing edits. After apply_listing_edit on a published listing, do not call request_publish_review unless the user explicitly asked for a review. Wait for explicit confirmation and then call confirm_publish_listing. If the user wants to end a published listing, call apply_listing_edit with editText that clearly ends the listing, then wait for confirmation and call confirm_publish_listing.`;

function pickSummaryFromDraft(result: any): WorkspaceDraft | null {
  if (!result || typeof result !== "object") {
    return null;
  }

  if (result.draft && typeof result.draft === "object") {
    return {
      draftId: typeof result.draftId === "string" ? result.draftId : null,
      title: result.draft.title,
      status: result.status || result.draft.status,
      price: result.draft.price,
      photos: Array.isArray(result.draft.photos) ? result.draft.photos : [],
      description: result.draft.description,
      categoryId: result.draft.categoryId,
      condition: result.draft.condition,
      itemSpecifics:
        result.draft.itemSpecifics && typeof result.draft.itemSpecifics === "object"
          ? result.draft.itemSpecifics
          : {},
    };
  }

  return null;
}

function pickValidation(result: any): WorkspaceValidation | null {
  if (
    result &&
    typeof result === "object" &&
    result.validation &&
    typeof result.validation === "object"
  ) {
    return {
      valid: Boolean(result.validation.valid),
      recommendedStatus: result.validation.recommendedStatus,
      missingFields: Array.isArray(result.validation.missingFields)
        ? result.validation.missingFields
        : [],
      missingAspectNames: Array.isArray(result.validation.missingAspectNames)
        ? result.validation.missingAspectNames
        : [],
      warnings: Array.isArray(result.validation.warnings)
        ? result.validation.warnings
        : [],
    };
  }
  if (!result || typeof result !== "object" || typeof result.valid !== "boolean") {
    return null;
  }

  return {
    valid: result.valid,
    recommendedStatus: result.recommendedStatus,
    missingFields: Array.isArray(result.missingFields) ? result.missingFields : [],
    missingAspectNames: Array.isArray(result.missingAspectNames)
      ? result.missingAspectNames
      : [],
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
  };
}

function formatToolLabel(toolName: string) {
  return toolName.replaceAll("_", " ");
}

function buildFunctionResponse(
  functionCall: FunctionCall,
  response: Record<string, unknown>
): LiveClientToolResponse {
  return {
    functionResponses: [
      {
        id: functionCall.id,
        name: functionCall.name,
        response,
      },
    ],
  };
}

function normalizeLiveToolArgs(
  toolName: string,
  args: Record<string, unknown>,
  currentDraftId: string | null
): Record<string, unknown> {
  const normalizedArgs = { ...args };
  if (
    currentDraftId &&
    [
      "submit_listing_facts",
      "request_publish_review",
      "apply_listing_edit",
      "confirm_publish_listing",
    ].includes(toolName) &&
    !(typeof normalizedArgs.draftId === "string" && normalizedArgs.draftId.trim())
  ) {
    normalizedArgs.draftId = currentDraftId;
  }

  if (
    toolName === "apply_listing_edit" &&
    !(typeof normalizedArgs.editText === "string" && normalizedArgs.editText.trim())
  ) {
    if (
      typeof normalizedArgs.editFacts === "string" &&
      normalizedArgs.editFacts.trim()
    ) {
      normalizedArgs.editText = normalizedArgs.editFacts.trim();
    } else if (
      typeof normalizedArgs.factsText === "string" &&
      normalizedArgs.factsText.trim()
    ) {
      normalizedArgs.editText = normalizedArgs.factsText.trim();
    } else if (
      typeof normalizedArgs.text === "string" &&
      normalizedArgs.text.trim()
    ) {
      normalizedArgs.editText = normalizedArgs.text.trim();
    } else if (
      typeof normalizedArgs.message === "string" &&
      normalizedArgs.message.trim()
    ) {
      normalizedArgs.editText = normalizedArgs.message.trim();
    } else if (
      typeof normalizedArgs.price === "string" &&
      normalizedArgs.price.trim()
    ) {
      normalizedArgs.editText = `Change price to ${normalizedArgs.price.trim()}.`;
    } else if (
      typeof normalizedArgs.price === "number" &&
      Number.isFinite(normalizedArgs.price)
    ) {
      normalizedArgs.editText = `Change price to ${normalizedArgs.price} EUR.`;
    }
  }

  return normalizedArgs;
}

function createCacheBust() {
  return `${Date.now()}`;
}

async function recordToolResponseEvent(
  agent: ReturnType<typeof useAgentOrchestrator>,
  {
    eventType,
    traceId,
    draftId,
    functionCallId,
    toolName,
    payload,
    error,
  }: {
    eventType:
      | "live_tool_response_send_started"
      | "live_tool_response_sent"
      | "live_tool_response_send_failed";
    traceId?: string | null;
    draftId: string | null;
    functionCallId: string | null;
    toolName: string;
    payload: Record<string, unknown>;
    error?: { code: string; message: string; details?: unknown } | null;
  }
) {
  await agent.recordLiveEvent({
    eventType,
    traceId: traceId || agent.traceId,
    draftId,
    functionCallId,
    toolName,
    payload,
    error: error || undefined,
  });
}

function isReviewReady(
  draft: WorkspaceDraft | null,
  validation: WorkspaceValidation | null
) {
  return Boolean(
    draft?.draftId &&
      validation?.valid &&
      validation?.recommendedStatus === "ready"
  );
}

type ListingWorkspaceProps = {
  capturedAssets?: UploadedMediaAsset[];
};

function ListingWorkspaceComponent({
  capturedAssets = [],
}: ListingWorkspaceProps) {
  const { client, setConfig } = useLiveAPIContext();
  const [toolDeclarations, setToolDeclarations] = useState<Tool[]>([]);
  const [declarationsLoaded, setDeclarationsLoaded] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [currentDraft, setCurrentDraft] = useState<WorkspaceDraft | null>(null);
  const [validationState, setValidationState] = useState<WorkspaceValidation | null>(
    null
  );
  const [mediaAssets, setMediaAssets] = useState<any[]>([]);
  const [sellerListings, setSellerListings] = useState<ListingItem[]>([]);
  const [listingDetails, setListingDetails] = useState<any | null>(null);
  const [lastToolName, setLastToolName] = useState<string | null>(null);
  const [lastToolResult, setLastToolResult] = useState<any | null>(null);
  const [mediaActionError, setMediaActionError] = useState<string | null>(null);
  const [mediaActionBusyIds, setMediaActionBusyIds] = useState<string[]>([]);
  const [dismissedReviewDraftId, setDismissedReviewDraftId] = useState<
    string | null
  >(null);
  const [pendingConfirmations, setPendingConfirmations] = useState<
    PendingConfirmation[]
  >([]);
  const handledCapturedAssetIdsRef = useRef<Set<string>>(new Set());
  const plannerGuidanceFingerprintRef = useRef<string | null>(null);

  const activePendingConfirmation = pendingConfirmations[0] || null;
  const agent = useAgentOrchestrator({
    client,
    currentDraftId: currentDraft?.draftId || null,
  });
  const toolCount = useMemo(() => {
    const declarations = toolDeclarations
      .filter((tool) => Array.isArray((tool as any).functionDeclarations))
      .flatMap((tool) => (tool as any).functionDeclarations as FunctionDeclaration[]);
    return declarations.length;
  }, [toolDeclarations]);

  const attachedAssetIds = useMemo(
    () =>
      new Set(
        mediaAssets
          .filter((asset) => asset?.draftId && asset.draftId === currentDraft?.draftId)
          .map((asset) => asset.assetId)
      ),
    [currentDraft?.draftId, mediaAssets]
  );
  const reviewReady = useMemo(
    () => isReviewReady(currentDraft, validationState),
    [currentDraft, validationState]
  );
  const reviewVisible =
    reviewReady && currentDraft?.draftId !== dismissedReviewDraftId;
  const missingFields = validationState?.missingFields || [];
  const missingSpecifics = validationState?.missingAspectNames || [];
  const validationWarnings = validationState?.warnings || [];
  const visibleSpecifics = currentDraft?.itemSpecifics
    ? Object.entries(currentDraft.itemSpecifics).slice(0, 6)
    : [];
  const draftStatusLabel = currentDraft?.status || "draft";
  const photoCount = Array.isArray(currentDraft?.photos)
    ? currentDraft.photos.length
    : mediaAssets.length;

  const applyToolResult = useCallback((toolName: string, result: any) => {
    setLastToolName(toolName);
    setLastToolResult(result);

    const nextDraft = pickSummaryFromDraft(result);
    if (nextDraft) {
      setCurrentDraft(nextDraft);
    }

    const nextValidation = pickValidation(result);
    if (nextValidation) {
      setValidationState(nextValidation);
    }

    if (toolName === "list_media_assets" && Array.isArray(result?.items)) {
      setMediaAssets(result.items);
    }

    if (toolName === "attach_media_to_draft") {
      setMediaAssets((previous) => {
        const attached = Array.isArray(result?.attachedAssets)
          ? result.attachedAssets
          : [];
        const byId = new Map(previous.map((item) => [item.assetId, item]));
        for (const item of attached) {
          byId.set(item.assetId, item);
        }
        return [...byId.values()];
      });
      setCurrentDraft((previous) =>
        previous
          ? {
              ...previous,
              draftId: result?.draftId || previous.draftId,
              photos: Array.isArray(result?.photos) ? result.photos : previous.photos,
            }
          : previous
      );
    }

    if (toolName === "remove_media_from_draft") {
      const removedIds = Array.isArray(result?.removedAssetIds)
        ? result.removedAssetIds
        : [];
      setMediaAssets((previous) =>
        previous.filter((asset) => !removedIds.includes(asset.assetId))
      );
      setCurrentDraft((previous) =>
        previous
          ? {
              ...previous,
              draftId: result?.draftId || previous.draftId,
              photos: Array.isArray(result?.photos) ? result.photos : previous.photos,
            }
          : previous
      );
    }

    if (toolName === "get_user_listings" && Array.isArray(result?.items)) {
      setSellerListings(result.items);
    }

    if (toolName === "get_listing_details" && result?.offerId) {
      setListingDetails(result);
    }

    if (toolName === "publish_listing" && result?.offerId) {
      setListingDetails(result);
    }
    if (toolName === "confirm_publish_listing" && result?.offerId) {
      setListingDetails(result);
    }
  }, []);

  const executeDirectToolRoute = useCallback(
    async (
      path: string,
      method: "GET" | "POST",
      payload?: Record<string, unknown>
    ) => {
      const response = await fetch(`${BACKEND_URL}${path}`, {
        method,
        credentials: "include",
        headers:
          method === "POST"
            ? {
                "content-type": "application/json",
              }
            : undefined,
        body: method === "POST" ? JSON.stringify(payload || {}) : undefined,
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(
          body.message || `Tool route request failed with status ${response.status}`
        );
      }
      return body;
    },
    []
  );

  useEffect(() => {
    if (!reviewReady && currentDraft?.draftId && dismissedReviewDraftId === currentDraft.draftId) {
      setDismissedReviewDraftId(null);
    }
  }, [currentDraft?.draftId, dismissedReviewDraftId, reviewReady]);

  const executeToolViaBackend = useCallback(
    async (
      toolName: string,
      args: Record<string, unknown>,
      confirmationToken?: string,
      functionCallId?: string
    ): Promise<ToolResponseOutcome> => {
      const normalizedArgs = normalizeLiveToolArgs(
        toolName,
        args,
        currentDraft?.draftId || null
      );
      try {
        const response = await fetch(`${BACKEND_URL}/api/gemini/tools/execute`, {
          method: "POST",
          credentials: "include",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            toolName,
            args: normalizedArgs,
            ...(functionCallId ? { functionCallId } : {}),
            ...(confirmationToken ? { confirmationToken } : {}),
          }),
        });
        const payload =
          (await response.json()) as GeminiToolExecutionSuccess | GeminiToolExecutionError;

        if (response.ok && payload.ok) {
          return {
            kind: "success",
            traceId: payload.traceId || null,
            result: payload.result,
          };
        }

        const errorPayload = payload as GeminiToolExecutionError;

        if (
          response.status === 409 &&
          errorPayload.code === "CONFIRMATION_REQUIRED" &&
          errorPayload.details?.confirmationToken
        ) {
          return {
            kind: "confirmation_required",
            traceId: errorPayload.details?.traceId || null,
            confirmationToken: errorPayload.details.confirmationToken,
            summary: errorPayload.details.confirmationSummary || null,
          };
        }

        return {
          kind: "error",
          traceId: errorPayload.details?.traceId || null,
          error: {
            ok: false,
            code: errorPayload.code || "GEMINI_TOOL_EXECUTION_FAILED",
            message: errorPayload.message || "Gemini tool execution failed.",
            details: errorPayload.details,
          },
        };
      } catch (error) {
        return {
          kind: "error",
          traceId: null,
          error: {
            ok: false,
            code: "NETWORK_ERROR",
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }
    },
    [currentDraft?.draftId]
  );

  const runBackendTool = useCallback(
    async (
      toolName: string,
      args: Record<string, unknown>,
      confirmationToken?: string,
      functionCallId?: string
    ) => {
      const outcome = await executeToolViaBackend(
        toolName,
        args,
        confirmationToken,
        functionCallId
      );
      if (outcome.kind === "success") {
        applyToolResult(toolName, outcome.result);
        void agent.observeTrace(outcome.traceId);
      }
      return outcome;
    },
    [agent, applyToolResult, executeToolViaBackend]
  );

  const queuePendingConfirmation = useCallback(
    ({
      origin,
      functionCallId,
      toolName,
      args,
      outcome,
    }: {
      origin: "toolcall" | "manual";
      functionCallId?: string | null;
      toolName: string;
      args: Record<string, unknown>;
      outcome: Extract<ToolResponseOutcome, { kind: "confirmation_required" }>;
    }) => {
      setPendingConfirmations((previous) => [
        ...previous,
        {
          origin,
          functionCallId: functionCallId || null,
          toolName,
          args,
          confirmationToken: outcome.confirmationToken,
          summary: outcome.summary,
        },
      ]);
    },
    []
  );

  const runManualToolAction = useCallback(
    async (
      toolName: string,
      args: Record<string, unknown>,
      confirmationToken?: string
    ) => {
      const outcome = await runBackendTool(toolName, args, confirmationToken);
      if (outcome.kind === "confirmation_required") {
        queuePendingConfirmation({
          origin: "manual",
          toolName,
          args,
          outcome,
        });
      }
      return outcome;
    },
    [queuePendingConfirmation, runBackendTool]
  );

  const resolveFunctionCall = useCallback(
    async (functionCall: FunctionCall, confirmationToken?: string) => {
      const toolName = typeof functionCall.name === "string" ? functionCall.name : "";
      const args =
        functionCall.args && typeof functionCall.args === "object"
          ? functionCall.args
          : {};
      const outcome = await executeToolViaBackend(
        toolName,
        args as Record<string, unknown>,
        confirmationToken,
        functionCall.id
      );

      if (outcome.kind === "success") {
        applyToolResult(toolName, outcome.result);
        void agent.observeTrace(outcome.traceId);
        const draftId =
          typeof outcome.result?.draftId === "string"
            ? outcome.result.draftId
            : currentDraft?.draftId || null;
        const functionCallId = functionCall.id || null;
        try {
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_send_started",
            traceId: outcome.traceId || agent.traceId,
            draftId,
            functionCallId,
            toolName,
            payload: {
              responseKind: "success",
            },
          });
          client.sendToolResponse(
            buildFunctionResponse(functionCall, {
              output: outcome.result,
            })
          );
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_sent",
            traceId: outcome.traceId || agent.traceId,
            draftId,
            functionCallId,
            toolName,
            payload: {
              responseKind: "success",
            },
          });
        } catch (error) {
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_send_failed",
            traceId: outcome.traceId || agent.traceId,
            draftId,
            functionCallId,
            toolName,
            payload: {
              responseKind: "success",
            },
            error: {
              code: "LIVE_TOOL_RESPONSE_SEND_FAILED",
              message: error instanceof Error ? error.message : String(error),
            },
          });
        }
        return;
      }

      if (outcome.kind === "confirmation_required") {
        void agent.observeTrace(outcome.traceId);
        queuePendingConfirmation({
          origin: "toolcall",
          functionCallId: functionCall.id || `${toolName}-${Date.now()}`,
          toolName,
          args: args as Record<string, unknown>,
          outcome,
        });
        return;
      }

      const draftId = currentDraft?.draftId || null;
      const functionCallId = functionCall.id || null;
      try {
        await recordToolResponseEvent(agent, {
          eventType: "live_tool_response_send_started",
          traceId: outcome.traceId || agent.traceId,
          draftId,
          functionCallId,
          toolName,
          payload: {
            responseKind: "error",
            code: outcome.error.code,
          },
        });
        client.sendToolResponse(
          buildFunctionResponse(functionCall, {
            error: outcome.error,
          })
        );
        await recordToolResponseEvent(agent, {
          eventType: "live_tool_response_sent",
          traceId: outcome.traceId || agent.traceId,
          draftId,
          functionCallId,
          toolName,
          payload: {
            responseKind: "error",
            code: outcome.error.code,
          },
        });
      } catch (error) {
        await recordToolResponseEvent(agent, {
          eventType: "live_tool_response_send_failed",
          traceId: outcome.traceId || agent.traceId,
          draftId,
          functionCallId,
          toolName,
          payload: {
            responseKind: "error",
            code: outcome.error.code,
          },
          error: {
            code: "LIVE_TOOL_RESPONSE_SEND_FAILED",
            message: error instanceof Error ? error.message : String(error),
          },
        });
      }
      void agent.observeTrace(outcome.traceId);
    },
    [
      agent,
      applyToolResult,
      client,
      currentDraft?.draftId,
      executeToolViaBackend,
      queuePendingConfirmation,
    ]
  );

  useEffect(() => {
    if (capturedAssets.length === 0) {
      return;
    }

    setMediaAssets((previous) => {
      const byId = new Map(previous.map((item) => [item.assetId, item]));
      for (const asset of capturedAssets) {
        byId.set(asset.assetId, asset);
      }
      return [...byId.values()];
    });
  }, [capturedAssets]);

  useEffect(() => {
    const draftId = currentDraft?.draftId;
    if (!draftId || capturedAssets.length === 0) {
      return;
    }

    const nextAttachableIds = capturedAssets
      .map((asset) => asset.assetId)
      .filter(
        (assetId) =>
          !handledCapturedAssetIdsRef.current.has(assetId) &&
          !attachedAssetIds.has(assetId)
      );

    if (nextAttachableIds.length === 0) {
      return;
    }

    let cancelled = false;
    setMediaActionBusyIds((previous) => [
      ...new Set([...previous, ...nextAttachableIds]),
    ]);

    void (async () => {
      let outcome:
        | { kind: "success" }
        | { kind: "error"; error: { message: string } };
      try {
        const result = await executeDirectToolRoute(
          "/api/tools/attach-media-to-draft",
          "POST",
          {
            draftId,
            assetIds: nextAttachableIds,
          }
        );
        applyToolResult("attach_media_to_draft", result);
        outcome = { kind: "success" };
      } catch (error) {
        outcome = {
          kind: "error",
          error: {
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }

      if (cancelled) {
        return;
      }

      setMediaActionBusyIds((previous) =>
        previous.filter((assetId) => !nextAttachableIds.includes(assetId))
      );

      if (outcome.kind === "success") {
        nextAttachableIds.forEach((assetId) =>
          handledCapturedAssetIdsRef.current.add(assetId)
        );
        setMediaActionError(null);
        return;
      }

      if (outcome.kind === "error") {
        setMediaActionError(outcome.error.message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applyToolResult, attachedAssetIds, capturedAssets, currentDraft?.draftId, executeDirectToolRoute]);

  useEffect(() => {
    if (activePendingConfirmation) {
      return;
    }

    let guidance = "";
    if (reviewVisible) {
      guidance =
        'Tell the user: "Your draft is ready. You can publish it or edit it."';
    } else if (
      typeof lastToolResult?.nextQuestion === "string" &&
      lastToolResult.nextQuestion.trim()
    ) {
      guidance = `Ask the user exactly this next question and wait for the answer: ${lastToolResult.nextQuestion}`;
    }

    if (!guidance) {
      return;
    }

    const fingerprint = JSON.stringify({
      draftId: currentDraft?.draftId || null,
      reviewVisible,
      guidance,
    });
    if (fingerprint === plannerGuidanceFingerprintRef.current) {
      return;
    }
    plannerGuidanceFingerprintRef.current = fingerprint;

    client.send([
      {
        text: `${BACKEND_PLANNER_PREFIX} ${guidance}`,
      },
    ]);
  }, [
    activePendingConfirmation,
    client,
    currentDraft?.draftId,
    lastToolResult?.nextQuestion,
    reviewVisible,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadToolDeclarations() {
      try {
        const response = await fetch(
          `${BACKEND_URL}/api/gemini/tools?bootstrap=${createCacheBust()}`,
          {
            credentials: "include",
            cache: "no-store",
          }
        );
        const payload = (await response.json()) as GeminiToolsPayload;
        if (!response.ok || !Array.isArray(payload.tools)) {
          throw new Error(
            payload.message ||
              `Gemini tools request failed with status ${response.status}`
          );
        }
        if (cancelled) {
          return;
        }

        setToolDeclarations(payload.tools);
        setConfig({
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
          },
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }],
          },
          tools: payload.tools,
        });
        setDeclarationsLoaded(true);
        setWorkspaceError(null);
      } catch (error) {
        if (!cancelled) {
          setWorkspaceError(
            error instanceof Error ? error.message : String(error)
          );
        }
      }
    }

    loadToolDeclarations();

    return () => {
      cancelled = true;
    };
  }, [setConfig]);

  useEffect(() => {
    const onToolCall = (toolCall: LiveServerToolCall) => {
      const functionCalls = Array.isArray(toolCall.functionCalls)
        ? toolCall.functionCalls
        : [];
      void (async () => {
        for (const functionCall of functionCalls) {
          await resolveFunctionCall(functionCall);
        }
      })();
    };

    const onToolCancellation = (
      toolCallCancellation: LiveServerToolCallCancellation
    ) => {
      const ids = new Set(toolCallCancellation.ids || []);
      if (ids.size === 0) {
        return;
      }
      setPendingConfirmations((previous) =>
        previous.filter((item) => !ids.has(item.functionCallId || ""))
      );
    };

    client.on("toolcall", onToolCall);
    client.on("toolcallcancellation", onToolCancellation);

    return () => {
      client.off("toolcall", onToolCall);
      client.off("toolcallcancellation", onToolCancellation);
    };
  }, [client, resolveFunctionCall]);

  const handleConfirmAction = useCallback(async () => {
    if (!activePendingConfirmation) {
      return;
    }
    setPendingConfirmations((previous) => previous.slice(1));
    if (
      activePendingConfirmation.origin === "toolcall" &&
      activePendingConfirmation.functionCallId
    ) {
      const functionCall: FunctionCall = {
        id: activePendingConfirmation.functionCallId,
        name: activePendingConfirmation.toolName,
        args: activePendingConfirmation.args,
      };
      await resolveFunctionCall(
        functionCall,
        activePendingConfirmation.confirmationToken
      );
      return;
    }

      await runManualToolAction(
        activePendingConfirmation.toolName,
        activePendingConfirmation.args,
        activePendingConfirmation.confirmationToken
      );
  }, [activePendingConfirmation, resolveFunctionCall, runManualToolAction]);

  const handleRejectAction = useCallback(() => {
    if (!activePendingConfirmation) {
      return;
    }

    void agent.recordLiveEvent({
      eventType: "tool_confirmation_rejected",
      traceId: agent.traceId,
      draftId: currentDraft?.draftId || null,
      functionCallId: activePendingConfirmation.functionCallId,
      toolName: activePendingConfirmation.toolName,
      payload: {
        args: activePendingConfirmation.args,
      },
    });
    void agent.recordLiveEvent({
      eventType: "tool_cancelled",
      traceId: agent.traceId,
      draftId: currentDraft?.draftId || null,
      functionCallId: activePendingConfirmation.functionCallId,
      toolName: activePendingConfirmation.toolName,
      payload: {
        args: activePendingConfirmation.args,
      },
    });
    if (
      activePendingConfirmation.origin === "toolcall" &&
      activePendingConfirmation.functionCallId
    ) {
      void (async () => {
        try {
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_send_started",
            traceId: agent.traceId,
            draftId: currentDraft?.draftId || null,
            functionCallId: activePendingConfirmation.functionCallId || null,
            toolName: activePendingConfirmation.toolName,
            payload: {
              responseKind: "cancelled",
              code: "USER_CANCELLED",
            },
          });
          client.sendToolResponse(
            buildFunctionResponse(
              {
                id: activePendingConfirmation.functionCallId || "",
                name: activePendingConfirmation.toolName,
              },
              {
                output: {
                  ok: false,
                  cancelled: true,
                  code: "USER_CANCELLED",
                  message: "The user declined this destructive action.",
                },
              }
            )
          );
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_sent",
            traceId: agent.traceId,
            draftId: currentDraft?.draftId || null,
            functionCallId: activePendingConfirmation.functionCallId || null,
            toolName: activePendingConfirmation.toolName,
            payload: {
              responseKind: "cancelled",
              code: "USER_CANCELLED",
            },
          });
        } catch (error) {
          await recordToolResponseEvent(agent, {
            eventType: "live_tool_response_send_failed",
            traceId: agent.traceId,
            draftId: currentDraft?.draftId || null,
            functionCallId: activePendingConfirmation.functionCallId || null,
            toolName: activePendingConfirmation.toolName,
            payload: {
              responseKind: "cancelled",
              code: "USER_CANCELLED",
            },
            error: {
              code: "LIVE_TOOL_RESPONSE_SEND_FAILED",
              message: error instanceof Error ? error.message : String(error),
            },
          });
        }
      })();
    }
    setPendingConfirmations((previous) => previous.slice(1));
  }, [activePendingConfirmation, agent, client, currentDraft?.draftId]);

  const handlePublishDraft = useCallback(() => {
    if (!currentDraft?.draftId) {
      return;
    }
    void runManualToolAction("confirm_publish_listing", {
      draftId: currentDraft.draftId,
      confirmed: true,
    });
  }, [currentDraft?.draftId, runManualToolAction]);

  const handleEditDraft = useCallback(() => {
    if (!currentDraft?.draftId) {
      return;
    }
    setDismissedReviewDraftId(currentDraft.draftId);
    client.send([
      {
        text: `${BACKEND_PLANNER_PREFIX} The user chose Edit for draft ${currentDraft.draftId}. Continue editing this same draft and ask only one concise follow-up question about the requested changes.`,
      },
    ]);
  }, [client, currentDraft?.draftId]);

  const handleDetachAsset = useCallback(
    async (assetId: string) => {
      if (!currentDraft?.draftId) {
        return;
      }

      setMediaActionBusyIds((previous) => [...new Set([...previous, assetId])]);
      let outcome:
        | { kind: "success" }
        | { kind: "error"; error: { message: string } };
      try {
        const result = await executeDirectToolRoute(
          "/api/tools/remove-media-from-draft",
          "POST",
          {
            draftId: currentDraft.draftId,
            assetIds: [assetId],
          }
        );
        applyToolResult("remove_media_from_draft", result);
        outcome = { kind: "success" };
      } catch (error) {
        outcome = {
          kind: "error",
          error: {
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }
      setMediaActionBusyIds((previous) =>
        previous.filter((value) => value !== assetId)
      );

      if (outcome.kind === "error") {
        setMediaActionError(outcome.error.message);
        return;
      }

      handledCapturedAssetIdsRef.current.add(assetId);
      setMediaActionError(null);
    },
    [applyToolResult, currentDraft?.draftId, executeDirectToolRoute]
  );

  return (
    <section className="listing-workspace">
      {activePendingConfirmation ? (
        <div className="listing-workspace__confirmation" role="dialog" aria-modal="true">
          <div className="listing-workspace__confirmation-card">
            <p className="listing-workspace__eyebrow">Confirmation Required</p>
            <h2>
              {activePendingConfirmation.summary?.title ||
                formatToolLabel(activePendingConfirmation.toolName)}
            </h2>
            <p>
              {activePendingConfirmation.summary?.summary ||
                `Gemini requested ${formatToolLabel(
                  activePendingConfirmation.toolName
                )}.`}
            </p>
            <pre>
              {JSON.stringify(
                activePendingConfirmation.summary?.args ||
                  activePendingConfirmation.args,
                null,
                2
              )}
            </pre>
            <div className="listing-workspace__confirmation-actions">
              <button type="button" onClick={handleRejectAction}>
                No
              </button>
              <button type="button" onClick={handleConfirmAction}>
                Yes
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="listing-workspace__top">
        {reviewVisible && currentDraft ? (
          <article className="listing-card listing-card--review">
            <h2>Your draft is ready</h2>
            <p className="listing-workspace__muted">
              You can publish this draft now or return to the live agent to edit it.
            </p>
            <div className="listing-workspace__pill-row">
              <span className="listing-workspace__pill">Status: {draftStatusLabel}</span>
              <span className="listing-workspace__pill">Photos: {photoCount}</span>
              <span className="listing-workspace__pill">
                {validationState?.valid ? "Validation passed" : "Ready for review"}
              </span>
            </div>
            {currentDraft.description ? (
              <p className="listing-workspace__muted">{currentDraft.description}</p>
            ) : null}
            <div className="listing-workspace__confirmation-actions">
              <button type="button" onClick={handleEditDraft}>
                Edit
              </button>
              <button type="button" onClick={handlePublishDraft}>
                Publish
              </button>
            </div>
          </article>
        ) : null}

        <article className="listing-card listing-card--summary">
          <p className="listing-workspace__eyebrow">Compact Draft Summary</p>
          <h2>{currentDraft?.title || "Waiting for the first draft"}</h2>
          <p className="listing-workspace__muted">
            {declarationsLoaded
              ? `${toolCount} Gemini tools loaded.`
              : "Loading tool declarations..."}{" "}
            {workspaceError
              ? `Runtime error: ${workspaceError}`
              : lastToolName
                ? `Last tool: ${formatToolLabel(lastToolName)}.`
                : "Backend validation stays authoritative."}
          </p>
          {currentDraft ? (
            <>
              <div className="listing-workspace__summary-grid">
                <div className="listing-workspace__summary-item">
                  <span>Status</span>
                  <strong>{draftStatusLabel}</strong>
                </div>
                <div className="listing-workspace__summary-item">
                  <span>Price</span>
                  <strong>
                    {currentDraft.price === null || currentDraft.price === undefined
                      ? "unset"
                      : currentDraft.price}
                  </strong>
                </div>
                <div className="listing-workspace__summary-item">
                  <span>Condition</span>
                  <strong>{currentDraft.condition || "unset"}</strong>
                </div>
                <div className="listing-workspace__summary-item">
                  <span>Category</span>
                  <strong>{currentDraft.categoryId || "unset"}</strong>
                </div>
                <div className="listing-workspace__summary-item">
                  <span>Photos</span>
                  <strong>{photoCount}</strong>
                </div>
                <div className="listing-workspace__summary-item">
                  <span>Validation</span>
                  <strong>{validationState?.valid ? "ready" : "needs input"}</strong>
                </div>
              </div>

              {visibleSpecifics.length > 0 ? (
                <div className="listing-workspace__pill-row">
                  {visibleSpecifics.map(([key, value]) => (
                    <span key={key} className="listing-workspace__pill">
                      {key}: {String(value)}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="listing-workspace__validation-box">
                <p>
                  Missing fields: {missingFields.length ? missingFields.join(", ") : "none"}
                </p>
                <p>
                  Missing specifics:{" "}
                  {missingSpecifics.length ? missingSpecifics.join(", ") : "none"}
                </p>
                {validationWarnings.length > 0 ? (
                  <p>Warnings: {validationWarnings.join(", ")}</p>
                ) : null}
              </div>
            </>
          ) : (
            <p className="listing-workspace__muted">
              No draft has been loaded yet. Start speaking, upload photos, or let
              Gemini create the first listing draft.
            </p>
          )}
        </article>

        <article className="listing-card listing-card--media">
          <h2>Attached Media</h2>
          {mediaAssets.length > 0 ? (
            <div className="listing-workspace__media-grid">
              {mediaAssets.slice(0, 8).map((asset) => {
                const isAttached =
                  !!currentDraft?.draftId &&
                  (asset.draftId === currentDraft.draftId ||
                    attachedAssetIds.has(asset.assetId));
                const isBusy = mediaActionBusyIds.includes(asset.assetId);

                return (
                  <article
                    key={asset.assetId}
                    className="listing-workspace__media-item"
                  >
                    <img
                      src={asset.url}
                      alt={asset.originalFileName || asset.assetName}
                    />
                    <div className="listing-workspace__media-meta">
                      <p>{asset.originalFileName || asset.assetName}</p>
                      <span
                        className={
                          isAttached
                            ? "listing-workspace__media-badge is-attached"
                            : "listing-workspace__media-badge"
                        }
                      >
                        {isAttached ? "Attached" : "Staged"}
                      </span>
                    </div>
                    {isAttached ? (
                      <button
                        type="button"
                        className="listing-workspace__media-action"
                        disabled={isBusy}
                        onClick={() => void handleDetachAsset(asset.assetId)}
                      >
                        {isBusy ? "Removing..." : "Detach"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="listing-workspace__media-action"
                        disabled
                      >
                        {currentDraft?.draftId ? "Pending attach" : "Create draft first"}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="listing-workspace__muted">
              Use the camera button below to capture listing photos, or upload them
              from your device.
            </p>
          )}
          {mediaActionError ? (
            <p className="listing-workspace__media-error">{mediaActionError}</p>
          ) : null}
        </article>
      </div>

      <div className="listing-workspace__advanced">
        <details className="listing-card listing-card--advanced">
          <summary>Advanced diagnostics</summary>
          <div className="listing-workspace__advanced-content">
            <article className="listing-card listing-card--nested">
              <h2>Tool Runtime</h2>
              <ul>
                <li>
                  {declarationsLoaded
                    ? `${toolCount} Gemini tools loaded.`
                    : "Loading tool declarations..."}
                </li>
                <li>
                  {workspaceError
                    ? `Runtime error: ${workspaceError}`
                    : "Backend validation is the source of truth."}
                </li>
                <li>
                  {lastToolName
                    ? `Last tool: ${formatToolLabel(lastToolName)}`
                    : "Waiting for the first tool call."}
                </li>
              </ul>
            </article>

            <article className="listing-card listing-card--nested">
              <h2>Validation</h2>
              {validationState ? (
                <ul>
                  <li>Valid: {validationState.valid ? "yes" : "no"}</li>
                  <li>
                    Missing fields: {missingFields.length ? missingFields.join(", ") : "none"}
                  </li>
                  <li>
                    Missing specifics:{" "}
                    {missingSpecifics.length ? missingSpecifics.join(", ") : "none"}
                  </li>
                </ul>
              ) : (
                <p className="listing-workspace__muted">
                  Validation results will appear after Gemini checks a draft.
                </p>
              )}
            </article>

            <ToolTrace
              traceId={agent.traceId}
              traceEvents={agent.traceEvents}
              plannerSummary={agent.plannerSummary}
              plannerOutput={agent.plannerOutput}
              traceError={agent.traceError}
              plannerError={agent.plannerError}
            />
          </div>
        </details>

        <details className="listing-card listing-card--advanced">
          <summary>Seller listings</summary>
          <div className="listing-workspace__advanced-content">
            {sellerListings.length > 0 ? (
              <ul>
                {sellerListings.slice(0, 6).map((listing) => (
                  <li key={listing.offerId}>
                    {listing.title} · {listing.status || "unknown"} ·{" "}
                    {listing.price || "no price"} {listing.currency || ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="listing-workspace__muted">
                Seller listings will appear once the backend refreshes them.
              </p>
            )}
          </div>
        </details>

        <details className="listing-card listing-card--advanced">
          <summary>Latest tool payload</summary>
          <div className="listing-workspace__advanced-content">
            <pre>{JSON.stringify(lastToolResult || listingDetails || {}, null, 2)}</pre>
          </div>
        </details>
      </div>
    </section>
  );
}

export default memo(ListingWorkspaceComponent);
