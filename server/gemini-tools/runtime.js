const crypto = require("crypto");
const { ZodError } = require("zod");
const { AppError } = require("../lib/app-error");
const { createSignedState, verifySignedState } = require("../lib/crypto");

const CONFIRMATION_TOKEN_TTL_MS = 10 * 60 * 1000;

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashArgs(args) {
  return crypto
    .createHash("sha256")
    .update(stableStringify(args || {}))
    .digest("base64url");
}

function createNoopAuditLogger() {
  return {
    createTraceId() {
      return crypto.randomUUID();
    },
    async listBySeller() {
      return [];
    },
    normalizeError(error) {
      if (!error) {
        return null;
      }
      return {
        code: error.code || "INTERNAL_ERROR",
        message: error.message || String(error),
        details: error.details,
      };
    },
    async record() {
      return null;
    },
  };
}

function createGeminiToolRuntime({ registry, sessionSecret, toolAuditLogger }) {
  const auditLogger = toolAuditLogger || createNoopAuditLogger();

  async function findDuplicateToolSuccess({
    sellerKey,
    functionCallId,
    toolName,
  }) {
    if (!sellerKey || !functionCallId || !toolName) {
      return null;
    }
    const events = await auditLogger.listBySeller(sellerKey, {
      functionCallId,
      toolName,
      limit: 50,
    });
    return (
      events.find(
        (event) =>
          event.eventType === "tool_succeeded" &&
          event.functionCallId === functionCallId &&
          event.toolName === toolName &&
          event.payload &&
          typeof event.payload === "object" &&
          "result" in event.payload
      ) || null
    );
  }

  function getToolsPayload() {
    return {
      tools: [
        {
          functionDeclarations: registry.listDeclarations(),
        },
      ],
      destructiveToolNames: registry.listDestructiveToolNames(),
    };
  }

  function createConfirmationToken({ sessionId, toolName, args, traceId }) {
    return createSignedState(sessionSecret, {
      sessionId,
      toolName,
      argsHash: hashArgs(args || {}),
      traceId,
      issuedAt: Date.now(),
    });
  }

  function verifyConfirmationToken({ token, sessionId, toolName, args }) {
    let payload;
    try {
      payload = verifySignedState(sessionSecret, token);
    } catch (_error) {
      throw new AppError({
        status: 409,
        code: "CONFIRMATION_TOKEN_INVALID",
        message: "The destructive action confirmation token is invalid.",
      });
    }

    if (payload.sessionId !== sessionId || payload.toolName !== toolName) {
      throw new AppError({
        status: 409,
        code: "CONFIRMATION_TOKEN_INVALID",
        message: "The destructive action confirmation token does not match this tool call.",
      });
    }

    if (payload.argsHash !== hashArgs(args || {})) {
      throw new AppError({
        status: 409,
        code: "CONFIRMATION_TOKEN_INVALID",
        message: "The destructive action confirmation token does not match the requested arguments.",
      });
    }

    if (Date.now() - Number(payload.issuedAt || 0) > CONFIRMATION_TOKEN_TTL_MS) {
      throw new AppError({
        status: 409,
        code: "CONFIRMATION_TOKEN_EXPIRED",
        message: "The destructive action confirmation token has expired.",
      });
    }

    return payload;
  }

  async function execute({ toolName, args, confirmationToken, functionCallId }, context) {
    const adapter = registry.get(toolName);
    const traceId = auditLogger.createTraceId();
    if (!adapter) {
      await auditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        functionCallId: functionCallId || null,
        toolName,
        eventType: "tool_failed",
        status: "failed",
        source: "backend_runtime",
        error: {
          code: "UNKNOWN_GEMINI_TOOL",
          message: `Unknown Gemini tool '${toolName}'.`,
        },
        payload: {
          rawArgs: args || {},
        },
      });
      throw new AppError({
        status: 404,
        code: "UNKNOWN_GEMINI_TOOL",
        message: `Unknown Gemini tool '${toolName}'.`,
      });
    }

    let confirmedTraceId = traceId;
    let confirmationPayload = null;

    const duplicateSuccessEvent = await findDuplicateToolSuccess({
      sellerKey: context.sellerKey,
      functionCallId: functionCallId || null,
      toolName,
    });
    if (duplicateSuccessEvent) {
      const result = adapter.validateOutput(
        duplicateSuccessEvent.payload?.result || {}
      );
      await auditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: duplicateSuccessEvent.draftId || null,
        functionCallId: functionCallId || null,
        toolName,
        eventType: "tool_duplicate_ignored",
        status: "info",
        source: "backend_runtime",
        payload: {
          originalEventId: duplicateSuccessEvent.eventId,
          originalTraceId: duplicateSuccessEvent.traceId,
        },
      });
      return {
        result,
        traceId: duplicateSuccessEvent.traceId || traceId,
      };
    }

    await auditLogger.record({
      traceId,
      sessionId: context.sessionId,
      sellerKey: context.sellerKey,
      functionCallId: functionCallId || null,
      toolName,
      eventType: "tool_requested",
      status: "received",
      source: "backend_runtime",
      payload: {
        rawArgs: args || {},
      },
    });

    try {
      let normalizedArgs = args || {};
      let parsedArgs;
      try {
        normalizedArgs =
          typeof adapter.normalizeInput === "function"
            ? adapter.normalizeInput(args || {}, context)
            : args || {};
        parsedArgs = adapter.parseInput(normalizedArgs);
      } catch (error) {
        const normalizedInputError =
          error instanceof ZodError
            ? new AppError({
                status: 400,
                code: "INVALID_GEMINI_TOOL_INPUT",
                message: "Gemini tool input did not match the declared schema.",
                details: error.flatten(),
              })
            : error;
        await auditLogger.record({
          traceId,
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          functionCallId: functionCallId || null,
          toolName,
          eventType: "tool_failed",
          status: "failed",
          source: "backend_runtime",
          error:
            error instanceof ZodError
              ? {
                  code: "INVALID_GEMINI_TOOL_INPUT",
                  message: "Gemini tool input did not match the declared schema.",
                  details: error.flatten(),
                }
              : normalizedInputError,
          payload: {
            rawArgs: args || {},
            normalizedArgs,
          },
        });
        throw normalizedInputError;
      }

      await auditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        functionCallId: functionCallId || null,
        toolName,
        eventType: "tool_input_validated",
        status: "validated",
        source: "backend_runtime",
        payload: {
          rawArgs: args || {},
          normalizedArgs,
          parsedArgs,
        },
      });

      if (adapter.destructive) {
        if (!confirmationToken) {
          const issuedToken = createConfirmationToken({
            sessionId: context.sessionId,
            toolName,
            args: parsedArgs,
            traceId,
          });
          await auditLogger.record({
            traceId,
            sessionId: context.sessionId,
            sellerKey: context.sellerKey,
            functionCallId: functionCallId || null,
            toolName,
            eventType: "tool_confirmation_required",
            status: "awaiting_confirmation",
            source: "backend_runtime",
            payload: {
              parsedArgs,
            },
          });
          throw new AppError({
            status: 409,
            code: "CONFIRMATION_REQUIRED",
            message: `Tool '${toolName}' requires explicit UI confirmation.`,
            details: {
              toolName,
              traceId,
              confirmationToken: issuedToken,
              confirmationSummary: adapter.summarizeConfirmation(args || {}),
            },
          });
        }

        try {
          confirmationPayload = verifyConfirmationToken({
            token: confirmationToken,
            sessionId: context.sessionId,
            toolName,
            args: parsedArgs,
          });
          confirmedTraceId = confirmationPayload.traceId || traceId;
        } catch (error) {
          await auditLogger.record({
            traceId,
            sessionId: context.sessionId,
            sellerKey: context.sellerKey,
            functionCallId: functionCallId || null,
            toolName,
            eventType: "tool_confirmation_rejected",
            status: "rejected",
            source: "backend_runtime",
            error,
            payload: {
              parsedArgs,
              confirmationTokenPresent: true,
            },
          });
          throw error;
        }

        await auditLogger.record({
          traceId: confirmedTraceId,
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          functionCallId: functionCallId || null,
          toolName,
          eventType: "tool_confirmation_used",
          status: "confirmed",
          source: "backend_runtime",
          payload: {
            parsedArgs,
          },
        });
      }

      const rawResult = await adapter.executeValidated(parsedArgs, {
        ...context,
        traceId: confirmedTraceId,
        functionCallId: functionCallId || null,
      });
      const result = adapter.validateOutput(rawResult);

      await auditLogger.record({
        traceId: confirmedTraceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: result?.draftId || parsedArgs?.draftId || null,
        functionCallId: functionCallId || null,
        toolName,
        eventType: "tool_succeeded",
        status: "succeeded",
        source: "backend_runtime",
        payload: {
          parsedArgs,
          result,
        },
      });

      return {
        result,
        traceId: confirmedTraceId,
      };
    } catch (error) {
      if (error instanceof AppError && error.code === "CONFIRMATION_REQUIRED") {
        throw error;
      }
      if (
        error instanceof AppError &&
        typeof error.code === "string" &&
        error.code.startsWith("CONFIRMATION_TOKEN_")
      ) {
        throw error;
      }
      if (error instanceof ZodError) {
        const normalizedOutputError = new AppError({
          status: 500,
          code: "INVALID_GEMINI_TOOL_OUTPUT",
          message: "Gemini tool output did not match the declared schema.",
          details: error.flatten(),
        });
        await auditLogger.record({
          traceId: confirmedTraceId,
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          functionCallId: functionCallId || null,
          toolName,
          eventType: "tool_failed",
          status: "failed",
          source: "backend_runtime",
          error: normalizedOutputError,
          payload: {
            rawArgs: args || {},
            confirmationTokenPresent: Boolean(confirmationToken),
          },
        });
        throw normalizedOutputError;
      }
      await auditLogger.record({
        traceId: confirmedTraceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        functionCallId: functionCallId || null,
        toolName,
        eventType: "tool_failed",
        status: "failed",
        source: "backend_runtime",
        error,
        payload: {
          rawArgs: args || {},
          confirmationTokenPresent: Boolean(confirmationToken),
        },
      });
      throw error;
    }
  }

  return {
    auditLogger,
    execute,
    getToolsPayload,
  };
}

module.exports = {
  CONFIRMATION_TOKEN_TTL_MS,
  createGeminiToolRuntime,
  hashArgs,
};
