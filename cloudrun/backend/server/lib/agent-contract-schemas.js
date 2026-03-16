const { z } = require("zod");
const { listingDraftPatchSchema } = require("./listing-draft-schema");

const isoDateTimeSchema = z.string().datetime({ offset: true });

const auditEventTypeSchema = z.enum([
  "live_session_started",
  "live_session_closed",
  "live_tool_call_received",
  "live_tool_response_send_started",
  "live_tool_response_sent",
  "live_tool_response_send_failed",
  "planner_requested",
  "planner_validated",
  "planner_failed",
  "tool_requested",
  "tool_input_validated",
  "tool_confirmation_required",
  "tool_confirmation_used",
  "tool_confirmation_rejected",
  "tool_duplicate_ignored",
  "tool_succeeded",
  "tool_failed",
  "tool_cancelled",
  "route_failed",
]);

const auditStatusSchema = z.enum([
  "started",
  "received",
  "validated",
  "awaiting_confirmation",
  "confirmed",
  "rejected",
  "succeeded",
  "failed",
  "cancelled",
  "info",
]);

const auditErrorSchema = z
  .object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.unknown().optional(),
  })
  .nullable()
  .default(null);

const auditEventSchema = z.object({
  eventId: z.string().min(1).optional(),
  traceId: z.string().min(1),
  sessionId: z.string().min(1),
  sellerKey: z.string().min(1),
  draftId: z.string().min(1).nullable().default(null),
  functionCallId: z.string().min(1).nullable().default(null),
  toolName: z.string().min(1).nullable().default(null),
  eventType: auditEventTypeSchema,
  status: auditStatusSchema,
  source: z
    .enum(["frontend_live", "backend_route", "backend_runtime", "planner", "ebay_service"])
    .default("backend_runtime"),
  payload: z.unknown().default(null),
  error: auditErrorSchema,
  timestamp: isoDateTimeSchema.optional(),
});

const traceQuerySchema = z.object({
  traceId: z.string().trim().min(1).optional(),
  draftId: z.string().trim().min(1).optional(),
  toolName: z.string().trim().min(1).optional(),
  functionCallId: z.string().trim().min(1).optional(),
  limit: z
    .union([z.number().int().positive(), z.string().trim().min(1)])
    .optional()
    .transform((value) => {
      if (value == null) {
        return 50;
      }
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(1, Math.min(parsed, 200)) : 50;
    }),
});

const liveEventInputSchema = z.object({
  traceId: z.string().trim().min(1).optional(),
  draftId: z.string().trim().min(1).nullable().optional(),
  functionCallId: z.string().trim().min(1).nullable().optional(),
  toolName: z.string().trim().min(1).nullable().optional(),
  eventType: z.enum([
    "live_session_started",
    "live_session_closed",
    "live_tool_call_received",
    "live_tool_response_send_started",
    "live_tool_response_sent",
    "live_tool_response_send_failed",
    "tool_confirmation_rejected",
    "tool_cancelled",
  ]),
  payload: z.unknown().optional(),
  error: auditErrorSchema.optional(),
});

const plannerConversationMessageSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().trim().min(1),
});

const plannerRequestSchema = z.object({
  traceId: z.string().trim().min(1).optional(),
  draftId: z.string().trim().min(1).optional(),
  latestUserMessage: z.string().trim().min(1).optional(),
  latestModelMessage: z.string().trim().min(1).optional(),
  conversation: z.array(plannerConversationMessageSchema).default([]),
  recentToolName: z.string().trim().min(1).optional(),
  recentToolResult: z.unknown().optional(),
});

const stateSummarySchema = z.object({
  draftId: z.string().nullable(),
  knownFacts: z.object({
    title: z.string().nullable(),
    categoryId: z.string().nullable(),
    condition: z.string().nullable(),
    price: z.number().nullable(),
    description: z.string().nullable(),
    itemSpecificKeys: z.array(z.string()),
    photoCount: z.number().int().nonnegative(),
  }),
  validation: z.object({
    valid: z.boolean(),
    recommendedStatus: z.string(),
    missingFields: z.array(z.string()),
    missingAspectNames: z.array(z.string()),
    warnings: z.array(z.string()),
  }),
  requiredAspectNames: z.array(z.string()),
  allowedConditionValues: z.array(z.string()),
  allowedNextTools: z.array(z.string()),
  sellerReadiness: z.object({
    connected: z.boolean(),
    completed: z.boolean(),
    hasMerchantLocation: z.boolean().optional(),
    hasPaymentPolicy: z.boolean().optional(),
    hasReturnPolicy: z.boolean().optional(),
    hasFulfillmentPolicy: z.boolean().optional(),
  }),
});

const plannerToolIntentSchema = z
  .object({
    toolName: z.string().trim().min(1),
    args: z.record(z.string(), z.unknown()).default({}),
  })
  .nullable()
  .default(null);

const plannerOutputSchema = z.object({
  draftPatch: listingDraftPatchSchema.partial().default({}),
  nextQuestion: z.string().nullable().default(null),
  toolIntent: plannerToolIntentSchema,
  reasonSummary: z.string().trim().min(1),
  doneForNow: z.boolean().default(false),
});

module.exports = {
  auditErrorSchema,
  auditEventSchema,
  auditEventTypeSchema,
  auditStatusSchema,
  liveEventInputSchema,
  plannerOutputSchema,
  plannerRequestSchema,
  stateSummarySchema,
  traceQuerySchema,
};
