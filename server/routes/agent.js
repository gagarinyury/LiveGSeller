const express = require("express");
const { ZodError } = require("zod");
const { AppError, toErrorResponse } = require("../lib/app-error");
const {
  liveEventInputSchema,
  plannerRequestSchema,
  plannerOutputSchema,
  stateSummarySchema,
  traceQuerySchema,
} = require("../lib/agent-contract-schemas");

function createAgentRouter({
  agentContextBuilder,
  agentPlanner,
  agentStateMachine,
  sellerContextService,
  toolAuditLogger,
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

  async function getAgentContext(req, res) {
    const session = await requireConnectedSession(req, res);
    const seller = await sellerContextService.resolve(session.sessionId);
    return {
      sessionId: session.sessionId,
      sellerKey: seller.sellerKey,
      seller,
    };
  }

  router.get("/trace", async (req, res) => {
    try {
      const context = await getAgentContext(req, res);
      req.__agentContext = context;
      const filters = traceQuerySchema.parse(req.query || {});
      const items = await toolAuditLogger.listBySeller(context.sellerKey, filters);
      res.json({
        ok: true,
        items,
        total: items.length,
      });
    } catch (error) {
      const context = req.__agentContext || null;
      if (context?.sessionId && context?.sellerKey) {
        await toolAuditLogger.record({
          traceId: toolAuditLogger.createTraceId(),
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          eventType: "route_failed",
          status: "failed",
          source: "backend_route",
          error,
          payload: {
            route: "GET /api/agent/trace",
          },
        });
      }
      const response = toErrorResponse(error, {
        status: 500,
        code: "AGENT_TRACE_FETCH_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/live-event", async (req, res) => {
    try {
      const context = await getAgentContext(req, res);
      req.__agentContext = context;
      const input = liveEventInputSchema.parse(req.body || {});
      const traceId = input.traceId || toolAuditLogger.createTraceId();
      const record = await toolAuditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: input.draftId || null,
        functionCallId: input.functionCallId || null,
        toolName: input.toolName || null,
        eventType: input.eventType,
        status:
          input.eventType === "tool_confirmation_rejected"
            ? "rejected"
            : input.eventType === "tool_cancelled"
              ? "cancelled"
              : input.eventType === "live_tool_response_send_started"
                ? "started"
              : input.eventType === "live_tool_response_sent"
                ? "succeeded"
                : input.eventType === "live_tool_response_send_failed"
                  ? "failed"
              : input.eventType === "live_tool_call_received"
                ? "received"
                : "started",
        source: "frontend_live",
        payload: input.payload || null,
        error: input.error || null,
      });
      res.status(201).json({
        ok: true,
        traceId,
        event: record,
      });
    } catch (error) {
      const context = req.__agentContext || null;
      if (context?.sessionId && context?.sellerKey) {
        await toolAuditLogger.record({
          traceId: toolAuditLogger.createTraceId(),
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          eventType: "route_failed",
          status: "failed",
          source: "backend_route",
          error,
          payload: {
            route: "POST /api/agent/live-event",
          },
        });
      }
      const response = toErrorResponse(error, {
        status: 500,
        code: "AGENT_LIVE_EVENT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/plan-next-step", async (req, res) => {
    try {
      const context = await getAgentContext(req, res);
      req.__agentContext = context;
      const input = plannerRequestSchema.parse(req.body || {});
      const agentContext = await agentContextBuilder.build(input, context);
      const summary = stateSummarySchema.parse(
        agentStateMachine.summarize({
          ...agentContext,
          latestUserMessage: input.latestUserMessage,
        })
      );
      const planned = await agentPlanner.plan(input, context, summary);
      const output = plannerOutputSchema.parse(planned.output);

      res.json({
        ok: true,
        traceId: planned.traceId,
        summary,
        planner: output,
      });
    } catch (error) {
      const context = req.__agentContext || null;
      if (context?.sessionId && context?.sellerKey) {
        await toolAuditLogger.record({
          traceId:
            typeof req.body?.traceId === "string"
              ? req.body.traceId
              : toolAuditLogger.createTraceId(),
          sessionId: context.sessionId,
          sellerKey: context.sellerKey,
          draftId:
            typeof req.body?.draftId === "string" ? req.body.draftId : null,
          eventType: "route_failed",
          status: "failed",
          source: "backend_route",
          error,
          payload: {
            route: "POST /api/agent/plan-next-step",
          },
        });
      }
      if (error instanceof ZodError) {
        const response = toErrorResponse(
          new AppError({
            status: 400,
            code: "INVALID_AGENT_REQUEST",
            message: "Agent planner request did not match the declared schema.",
            details: error.flatten(),
          })
        );
        res.status(response.status).json(response.body);
        return;
      }

      const response = toErrorResponse(error, {
        status: 500,
        code: "AGENT_PLAN_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createAgentRouter,
};
