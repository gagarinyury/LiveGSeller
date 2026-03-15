const crypto = require("crypto");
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

function createGeminiToolRuntime({ registry, sessionSecret }) {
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

  function createConfirmationToken({ sessionId, toolName, args }) {
    return createSignedState(sessionSecret, {
      sessionId,
      toolName,
      argsHash: hashArgs(args || {}),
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
  }

  async function execute({ toolName, args, confirmationToken }, context) {
    const adapter = registry.get(toolName);
    if (!adapter) {
      throw new AppError({
        status: 404,
        code: "UNKNOWN_GEMINI_TOOL",
        message: `Unknown Gemini tool '${toolName}'.`,
      });
    }

    if (adapter.destructive) {
      if (!confirmationToken) {
        throw new AppError({
          status: 409,
          code: "CONFIRMATION_REQUIRED",
          message: `Tool '${toolName}' requires explicit UI confirmation.`,
          details: {
            toolName,
            confirmationToken: createConfirmationToken({
              sessionId: context.sessionId,
              toolName,
              args,
            }),
            confirmationSummary: adapter.summarizeConfirmation(args || {}),
          },
        });
      }

      verifyConfirmationToken({
        token: confirmationToken,
        sessionId: context.sessionId,
        toolName,
        args,
      });
    }

    return adapter.run(args, context);
  }

  return {
    execute,
    getToolsPayload,
  };
}

module.exports = {
  CONFIRMATION_TOKEN_TTL_MS,
  createGeminiToolRuntime,
  hashArgs,
};
