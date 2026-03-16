const express = require("express");
const { ZodError } = require("zod");
const { toErrorResponse, AppError } = require("../lib/app-error");

function createGeminiToolsRouter({
  geminiToolRuntime,
  sellerContextService,
  requireConnectedSession,
}) {
  const router = express.Router();

  router.use((req, res, next) => {
    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, private"
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });

  async function getToolContext(req, res) {
    const session = await requireConnectedSession(req, res);
    const seller = await sellerContextService.resolve(session.sessionId);
    return {
      sessionId: session.sessionId,
      sellerKey: seller.sellerKey,
      seller,
    };
  }

  router.get("/", async (req, res) => {
    try {
      await getToolContext(req, res);
      res.json({
        ok: true,
        ...geminiToolRuntime.getToolsPayload(),
      });
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 500,
        code: "GEMINI_TOOLS_DISCOVERY_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/execute", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      req.__toolContext = context;
      const body = req.body || {};
      if (typeof body.toolName !== "string" || body.toolName.trim().length === 0) {
        throw new AppError({
          status: 400,
          code: "GEMINI_TOOL_NAME_REQUIRED",
          message: "toolName is required.",
        });
      }

      const result = await geminiToolRuntime.execute(
        {
          toolName: body.toolName,
          args: body.args || {},
          functionCallId:
            typeof body.functionCallId === "string" ? body.functionCallId : null,
          confirmationToken:
            typeof body.confirmationToken === "string"
              ? body.confirmationToken
              : null,
        },
        context
      );

      res.json({
        ok: true,
        toolName: body.toolName,
        traceId: result.traceId,
        result: result.result,
      });
    } catch (error) {
      const context = req.__toolContext || null;
      if (context?.sessionId && context?.sellerKey) {
        await geminiToolRuntime.auditLogger.record({
          traceId:
            typeof req.body?.traceId === "string"
              ? req.body.traceId
              : geminiToolRuntime.auditLogger.createTraceId(),
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          functionCallId:
            typeof req.body?.functionCallId === "string"
              ? req.body.functionCallId
              : null,
          toolName:
            typeof req.body?.toolName === "string" ? req.body.toolName : null,
          eventType: "route_failed",
          status: "failed",
          source: "backend_route",
          error,
          payload: {
            route: "POST /api/gemini/tools/execute",
          },
        });
      }
      if (error instanceof ZodError) {
        const response = toErrorResponse(
          new AppError({
            status: 400,
            code: "INVALID_GEMINI_TOOL_INPUT",
            message: "Gemini tool input did not match the declared schema.",
            details: error.flatten(),
          })
        );
        res.status(response.status).json(response.body);
        return;
      }
      const response = toErrorResponse(error, {
        status: 500,
        code: "GEMINI_TOOL_EXECUTION_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createGeminiToolsRouter,
};
