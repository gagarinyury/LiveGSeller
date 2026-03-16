const { z } = require("zod");
const { AppError } = require("../lib/app-error");
const { listingDraftSchema } = require("../lib/listing-draft-schema");

const reviewPayloadSchema = z.object({
  title: z.string(),
  photos: z.array(z.string().url()),
  price: z.number().nullable(),
  condition: z.string().nullable(),
  categoryId: z.string().nullable(),
  itemSpecifics: z.record(z.string(), z.unknown()),
  description: z.string(),
  status: z.string(),
});

const flowValidationSchema = z.object({
  valid: z.boolean(),
  recommendedStatus: z.string(),
  missingFields: z.array(z.string()),
  missingAspectNames: z.array(z.string()),
  warnings: z.array(z.string()),
});

const flowStateSchema = z.object({
  draftId: z.string().min(1),
  draft: listingDraftSchema,
  validation: flowValidationSchema,
  nextQuestion: z.string().nullable().default(null),
  reasonSummary: z.string().default(""),
  reviewReady: z.boolean(),
  review: reviewPayloadSchema.nullable().default(null),
  recentInternalActions: z
    .array(
      z.object({
        toolName: z.string().min(1),
      })
    )
    .default([]),
});

function buildReviewPayload(record, validation) {
  const draft =
    validation?.draft && typeof validation.draft === "object"
      ? validation.draft
      : record.draft;
  const status =
    draft?.status || record.status || validation?.recommendedStatus || "draft";
  const reviewReady =
    Boolean(validation?.valid) && validation?.recommendedStatus === "ready";

  return {
    draftId: record.draftId,
    draft,
    validation,
    nextQuestion: null,
    reasonSummary: reviewReady
      ? "The listing draft is ready for review."
      : "The listing draft still needs more information.",
    reviewReady,
    review: {
      title: draft.title || "",
      photos: Array.isArray(draft.photos) ? draft.photos : [],
      price:
        typeof draft.price === "number" && Number.isFinite(draft.price)
          ? draft.price
          : null,
      condition: draft.condition || null,
      categoryId: draft.categoryId || null,
      itemSpecifics:
        draft.itemSpecifics && typeof draft.itemSpecifics === "object"
          ? draft.itemSpecifics
          : {},
      description: draft.description || "",
      status,
    },
  };
}

function sanitizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function pickConditionHint(text, allowed) {
  const normalized = text.toLowerCase();
  if (!normalized) {
    return null;
  }
  const candidates = [
    ["used_very_good", ["very good", "очень хорош", "excellent used"]],
    ["used_good", ["used good", "good condition", "хорош", "good used"]],
    ["used_excellent", ["excellent", "like new", "mint"]],
    ["used_fair", ["fair", "acceptable"]],
    ["for_parts", ["parts", "broken", "repair"]],
    ["open_box", ["open box", "opened"]],
    ["new", ["brand new", "new"]],
  ];
  for (const [value, needles] of candidates) {
    if (!allowed.includes(value)) {
      continue;
    }
    if (needles.some((needle) => normalized.includes(needle))) {
      return value;
    }
  }
  return null;
}

function pickPriceHint(result) {
  if (typeof result?.suggestedPrice === "number") {
    return result.suggestedPrice;
  }
  if (typeof result?.medianPrice === "number") {
    return result.medianPrice;
  }
  return null;
}

function mapStructuredCondition(condition, allowedValues = []) {
  const normalized = sanitizeText(condition);
  if (!normalized) {
    return null;
  }
  if (allowedValues.includes(normalized)) {
    return normalized;
  }

  const upper = normalized.toUpperCase();
  const mapped =
    {
      USED_EXCELLENT: "used_excellent",
      USED_VERY_GOOD: "used_very_good",
      USED_GOOD: "used_good",
      USED_FAIR: "used_fair",
      FOR_PARTS: "for_parts",
      OPEN_BOX: "open_box",
      NEW: "new",
      VERY_GOOD: "used_very_good",
      EXCELLENT: "used_excellent",
      GOOD: "used_good",
      FAIR: "used_fair",
    }[upper] || null;

  if (mapped && allowedValues.includes(mapped)) {
    return mapped;
  }
  return null;
}

function pickStructuredPrice(price) {
  if (typeof price === "number" && Number.isFinite(price) && price >= 0) {
    return price;
  }
  if (price && typeof price === "object") {
    const numeric = price.value;
    if (typeof numeric === "number" && Number.isFinite(numeric) && numeric >= 0) {
      return numeric;
    }
  }
  return null;
}

function normalizeItemSpecificKey(key) {
  const normalized = sanitizeText(key).toLowerCase();
  if (!normalized) {
    return null;
  }

  const aliases = {
    brand: "Marque",
    marque: "Marque",
    model: "Modèle",
    modele: "Modèle",
    "modèle": "Modèle",
    color: "Couleur",
    colour: "Couleur",
    couleur: "Couleur",
    storage: "Capacité de stockage",
    "storage capacity": "Capacité de stockage",
    storagecapacity: "Capacité de stockage",
    "capacité de stockage": "Capacité de stockage",
  };

  return aliases[normalized] || sanitizeText(key);
}

function buildDraftPatchFromStructuredFacts(facts, allowedConditionValues = []) {
  if (!facts || typeof facts !== "object" || Array.isArray(facts)) {
    return {};
  }

  const patch = {};
  const title = sanitizeText(facts.title);
  const description = sanitizeText(facts.description);
  const categoryId = sanitizeText(facts.categoryId);
  const condition = mapStructuredCondition(
    facts.condition,
    allowedConditionValues
  );
  const price = pickStructuredPrice(facts.price);

  if (title) {
    patch.title = title;
  }
  if (description) {
    patch.description = description;
  }
  if (categoryId) {
    patch.categoryId = categoryId;
  }
  if (condition) {
    patch.condition = condition;
  }
  if (price !== null) {
    patch.price = price;
  }
  if (facts.itemSpecifics && typeof facts.itemSpecifics === "object") {
    patch.itemSpecifics = Object.fromEntries(
      Object.entries(facts.itemSpecifics)
        .map(([key, value]) => [normalizeItemSpecificKey(key), value])
        .filter(([key]) => typeof key === "string" && key.length > 0)
    );
  }

  return patch;
}

function createLiveFlowService({
  listingDraftLifecycleService,
  updateListingDraftService,
  validateListingDraftService,
  getUserListingsService,
  getListingDetailsService,
  publishListingService,
  agentContextBuilder,
  agentPlanner,
  agentStateMachine,
  internalActionRegistry,
}) {
  async function executeInternalAction(toolName, args, context, actions) {
    const adapter = internalActionRegistry.get(toolName);
    if (!adapter) {
      throw new AppError({
        status: 500,
        code: "INTERNAL_ACTION_NOT_FOUND",
        message: `Internal action '${toolName}' is not registered.`,
      });
    }
    const result = await adapter.run(args || {}, context);
    actions.push({
      toolName,
    });
    return result;
  }

  async function loadDraftState(draftId, context) {
    const agentContext = await agentContextBuilder.build(
      {
        draftId,
      },
      context
    );
    const draftRecord = await listingDraftLifecycleService.get({ draftId }, context);
    const validationResult = await validateListingDraftService.validate(
      {
        draftId,
        requiredAspects: agentContext.requiredAspectNames || [],
      },
      context
    );

    const normalizedDraftRecord = {
      ...draftRecord,
      draft:
        validationResult?.draft && typeof validationResult.draft === "object"
          ? validationResult.draft
          : draftRecord.draft,
      validation: {
        valid: Boolean(validationResult?.valid),
        recommendedStatus:
          validationResult?.recommendedStatus || draftRecord.status || "draft",
        missingFields: Array.isArray(validationResult?.missingFields)
          ? validationResult.missingFields
          : [],
        missingAspectNames: Array.isArray(validationResult?.missingAspectNames)
          ? validationResult.missingAspectNames
          : [],
        warnings: Array.isArray(validationResult?.warnings)
          ? validationResult.warnings
          : [],
      },
      status:
        validationResult?.draft?.status ||
        validationResult?.recommendedStatus ||
        draftRecord.status,
    };

    return {
      agentContext,
      draftRecord: normalizedDraftRecord,
      validationResult,
    };
  }

  async function finalizeFlowState({
    draftId,
    context,
    nextQuestion = null,
    reasonSummary = "",
    recentInternalActions = [],
  }) {
    const { draftRecord, validationResult } = await loadDraftState(draftId, context);
    return flowStateSchema.parse({
      ...buildReviewPayload(draftRecord, validationResult),
      nextQuestion,
      reasonSummary,
      recentInternalActions,
    });
  }

  async function planAndApply({
    draftId,
    latestUserMessage,
    recentToolName,
    recentToolResult,
    context,
  }) {
    const recentInternalActions = [];
    let loopDraftId = draftId;
    let loopToolName = recentToolName || null;
    let loopToolResult = recentToolResult || null;
    let lastPlannerOutput = null;

    for (let iteration = 0; iteration < 4; iteration += 1) {
      const plannerInput = {
        draftId: loopDraftId || undefined,
        latestUserMessage: latestUserMessage || undefined,
        recentToolName: loopToolName || undefined,
        recentToolResult: loopToolResult || undefined,
      };
      const agentContext = await agentContextBuilder.build(plannerInput, context);
      const summary = agentStateMachine.summarize({
        ...agentContext,
        latestUserMessage,
      });
      const planned = await agentPlanner.plan(plannerInput, context, summary);
      lastPlannerOutput = planned.output;

      if (
        loopDraftId &&
        planned.output.draftPatch &&
        Object.keys(planned.output.draftPatch).length > 0
      ) {
        loopToolResult = await executeInternalAction(
          "update_listing_draft",
          {
            draftId: loopDraftId,
            patch: planned.output.draftPatch,
          },
          context,
          recentInternalActions
        );
        loopToolName = "update_listing_draft";
        continue;
      }

      const nextTool = planned.output.toolIntent;
      if (nextTool && nextTool.toolName !== "publish_listing") {
        loopToolResult = await executeInternalAction(
          nextTool.toolName,
          nextTool.args || {},
          context,
          recentInternalActions
        );
        loopToolName = nextTool.toolName;
        if (!loopDraftId && nextTool.toolName === "create_listing_draft") {
          loopDraftId = loopToolResult?.draftId || null;
        }
        continue;
      }

      break;
    }

    if (!loopDraftId) {
      throw new AppError({
        status: 400,
        code: "DRAFT_ID_REQUIRED",
        message: "The live flow did not produce a draftId.",
      });
    }

    const nextQuestion = lastPlannerOutput?.nextQuestion || null;
    const reasonSummary =
      lastPlannerOutput?.reasonSummary ||
      "The backend orchestrator updated the draft state.";

    return finalizeFlowState({
      draftId: loopDraftId,
      context,
      nextQuestion,
      reasonSummary,
      recentInternalActions,
    });
  }

  async function startOrContinueListing(args, context) {
    let draftId = args.draftId || null;
    let recentToolName = null;
    let recentToolResult = null;

    if (!draftId) {
      recentToolResult = await executeInternalAction(
        "create_listing_draft",
        {},
        context,
        []
      );
      draftId = recentToolResult.draftId;
      recentToolName = "create_listing_draft";
    }

    return planAndApply({
      draftId,
      latestUserMessage: sanitizeText(args.intentText),
      recentToolName,
      recentToolResult,
      context,
    });
  }

  async function submitListingFacts(args, context) {
    const initialAgentContext = await agentContextBuilder.build(
      {
        draftId: args.draftId,
      },
      context
    );
    const initialSummary = agentStateMachine.summarize(initialAgentContext);
    const structuredPatch = buildDraftPatchFromStructuredFacts(
      args.facts,
      initialSummary.allowedConditionValues || []
    );

    const recentInternalActions = [];
    let recentToolName = null;
    let recentToolResult = null;

    if (Object.keys(structuredPatch).length > 0) {
      recentToolResult = await executeInternalAction(
        "update_listing_draft",
        {
          draftId: args.draftId,
          patch: structuredPatch,
        },
        context,
        recentInternalActions
      );
      recentToolName = "update_listing_draft";
    }

    const hints = {};
    if (sanitizeText(args.observedTitle)) {
      hints.title = sanitizeText(args.observedTitle);
    }
    if (sanitizeText(args.observedCondition)) {
      hints.condition = sanitizeText(args.observedCondition);
    }

    const factsText = [sanitizeText(args.factsText), hints.title, hints.condition]
      .filter(Boolean)
      .join(". ");

    return planAndApply({
      draftId: args.draftId,
      latestUserMessage: factsText,
      recentToolName,
      recentToolResult,
      context,
    });
  }

  async function requestPublishReview(args, context) {
    const initialAgentContext = await agentContextBuilder.build(
      {
        draftId: args.draftId,
      },
      context
    );
    await validateListingDraftService.validate(
      {
        draftId: args.draftId,
        requiredAspects: initialAgentContext.requiredAspectNames || [],
      },
      context
    );
    const agentContext = await agentContextBuilder.build(
      {
        draftId: args.draftId,
      },
      context
    );
    const summary = agentStateMachine.summarize(agentContext);
    const nextQuestion =
      summary.validation.valid && summary.validation.recommendedStatus === "ready"
        ? null
        : agentStateMachine.buildDeterministicPlan(summary).nextQuestion;

    return finalizeFlowState({
      draftId: args.draftId,
      context,
      nextQuestion,
      reasonSummary:
        nextQuestion == null
          ? "The listing draft is ready for review."
          : "The listing draft still needs more information before publish.",
      recentInternalActions: [],
    });
  }

  async function applyListingEdit(args, context) {
    return planAndApply({
      draftId: args.draftId,
      latestUserMessage: sanitizeText(args.editText),
      context,
    });
  }

  async function confirmPublishListing(args, context) {
    if (!args.confirmed) {
      throw new AppError({
        status: 400,
        code: "PUBLISH_CONFIRMATION_REQUIRED",
        message: "confirm_publish_listing requires confirmed=true.",
      });
    }
    return publishListingService.publish(
      {
        draftId: args.draftId,
        confirmed: true,
      },
      context
    );
  }

  async function buildFactsSuggestion(args, context) {
    const agentContext = await agentContextBuilder.build(
      {
        draftId: args.draftId,
        latestUserMessage: args.factsText,
      },
      context
    );
    const summary = agentStateMachine.summarize({
      ...agentContext,
      latestUserMessage: args.factsText,
    });
    const conditionHint = pickConditionHint(
      args.factsText,
      summary.allowedConditionValues || []
    );
    const priceHint = pickPriceHint(agentContext.recentPricingResult);
    return {
      summary,
      conditionHint,
      priceHint,
    };
  }

  return {
    applyListingEdit,
    buildFactsSuggestion,
    confirmPublishListing,
    getListingDetails: (args, context) => getListingDetailsService.get(args, context),
    getUserListings: (args, context) => getUserListingsService.list(args, context),
    requestPublishReview,
    startOrContinueListing,
    submitListingFacts,
  };
}

module.exports = {
  createLiveFlowService,
  flowStateSchema,
  reviewPayloadSchema,
};
