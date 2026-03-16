const { z } = require("zod");
const {
  plannerOutputSchema,
} = require("../lib/agent-contract-schemas");

function stripSchemaDialect(jsonSchema) {
  if (!jsonSchema || typeof jsonSchema !== "object") {
    return jsonSchema;
  }
  const { $schema: _ignored, ...rest } = jsonSchema;
  return rest;
}

function buildPlannerPrompt(summary, input, context) {
  return [
    "You are a planner for an eBay live listing assistant.",
    "Return only structured JSON that matches the provided schema.",
    "Do not invent unsupported condition values.",
    "Do not ask for facts that are already known.",
    "If a tool is needed, suggest only one safe next tool from allowedNextTools.",
    "create_listing_draft is creation-only. Never put listing content in its args.",
    "Use draftPatch for title, description, categoryId, price, condition, and item specifics.",
    "Act aggressively: if safe backend results already exist, propose draftPatch values instead of asking again.",
    "",
    "Current state summary:",
    JSON.stringify(summary, null, 2),
    "",
    "Current draft:",
    JSON.stringify(context.draft || {}, null, 2),
    "",
    "Recent tool result:",
    JSON.stringify(input.recentToolResult || null, null, 2),
    "",
    "Recent category result:",
    JSON.stringify(context.recentCategoryResult || null, null, 2),
    "",
    "Recent pricing result:",
    JSON.stringify(context.recentPricingResult || null, null, 2),
    "",
    "Recent conversation:",
    JSON.stringify(input.conversation || [], null, 2),
    "",
    "Latest user message:",
    JSON.stringify(input.latestUserMessage || null),
    "",
    "Latest model message:",
    JSON.stringify(input.latestModelMessage || null),
  ].join("\n");
}

function createAgentPlanner({
  config,
  aiClient,
  stateMachine,
  toolAuditLogger,
}) {
  const plannerResponseJsonSchema = stripSchemaDialect(
    z.toJSONSchema(plannerOutputSchema, {
      io: "output",
      unrepresentable: "any",
    })
  );

  async function plan(input, context, summary) {
    const traceId = input.traceId || toolAuditLogger.createTraceId();
    await toolAuditLogger.record({
      traceId,
      sessionId: context.sessionId,
      sellerKey: context.sellerKey,
      draftId: summary.draftId || null,
      eventType: "planner_requested",
      status: "started",
      source: "planner",
      payload: {
        latestUserMessage: input.latestUserMessage || null,
        latestModelMessage: input.latestModelMessage || null,
        recentToolName: input.recentToolName || null,
      },
    });

    const fallback = stateMachine.buildDeterministicPlan(summary, {
      ...input,
      recentCategoryResult: context.recentCategoryResult,
      recentPricingResult: context.recentPricingResult,
    });
    const model = config.gemini.plannerModel;

    if (!model) {
      const output = plannerOutputSchema.parse(fallback);
      await toolAuditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: summary.draftId || null,
        eventType: "planner_validated",
        status: "validated",
        source: "planner",
        payload: {
          mode: "deterministic_fallback",
          output,
        },
      });
      return {
        traceId,
        output,
      };
    }

    try {
      const response = await aiClient.models.generateContent({
        model,
        contents: buildPlannerPrompt(summary, input, context),
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: plannerResponseJsonSchema,
        },
      });

      const parsed = plannerOutputSchema.parse(
        JSON.parse(response.text || "{}")
      );
      const allowedTools = new Set(summary.allowedNextTools);
      const output =
        parsed.toolIntent && !allowedTools.has(parsed.toolIntent.toolName)
          ? {
              ...parsed,
              toolIntent: null,
              reasonSummary: `${parsed.reasonSummary} Tool intent was cleared because it is not allowed in the current state.`,
            }
          : parsed;

      await toolAuditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: summary.draftId || null,
        eventType: "planner_validated",
        status: "validated",
        source: "planner",
        payload: {
          mode: "gemini_structured",
          model,
          output,
        },
      });

      return {
        traceId,
        output,
      };
    } catch (error) {
      await toolAuditLogger.record({
        traceId,
        sessionId: context.sessionId,
        sellerKey: context.sellerKey,
        draftId: summary.draftId || null,
        eventType: "planner_failed",
        status: "failed",
        source: "planner",
        error,
        payload: {
          mode: "gemini_structured",
          model,
        },
      });

      const output = plannerOutputSchema.parse(fallback);
      return {
        traceId,
        output,
      };
    }
  }

  return {
    plan,
  };
}

module.exports = {
  createAgentPlanner,
};
