const { AppError } = require("../lib/app-error");

const ALLOWED_CONDITION_VALUES = [
  "new",
  "open_box",
  "used_excellent",
  "used_very_good",
  "used_good",
  "used_fair",
  "for_parts",
];

const LEGACY_CONDITION_MAP = {
  LIKE_NEW: "used_excellent",
  VERY_GOOD: "used_very_good",
  GOOD: "used_good",
  ACCEPTABLE: "used_fair",
};

function uniqueStrings(values) {
  return [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()))];
}

function isGenericListingIntent(text) {
  const normalized = String(text || "").trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return [
    "start a new listing.",
    "start a new listing",
    "continue this draft.",
    "continue this draft",
  ].includes(normalized);
}

function buildDeterministicNextQuestion(summary) {
  const validation = summary.validation;
  const firstMissingField = validation.missingFields[0] || null;
  if (firstMissingField === "title") {
    return "What title should I use for this listing?";
  }
  if (firstMissingField === "categoryId") {
    return "What category best fits this item?";
  }
  if (firstMissingField === "condition") {
    return `What condition fits best? Use one of: ${summary.allowedConditionValues.join(", ")}.`;
  }
  if (firstMissingField === "price") {
    return "What price do you want to list it for?";
  }
  if (firstMissingField === "description") {
    return "What short seller description should I use?";
  }
  if (firstMissingField === "photos") {
    return "Please add listing photos before publishing.";
  }
  if (validation.missingAspectNames[0]) {
    return `I still need this item detail: ${validation.missingAspectNames[0]}.`;
  }
  return null;
}

function buildAllowedNextTools(summary, latestUserMessage = "") {
  const allowed = ["list_listing_drafts", "get_user_listings"];
  const message = String(latestUserMessage || "").trim();
  const itemQueryMessage = isGenericListingIntent(message) ? "" : message;

  if (!summary.draftId && message) {
    allowed.push("create_listing_draft");
  }
  if (!summary.knownFacts.categoryId && (itemQueryMessage || summary.knownFacts.title)) {
    allowed.push("suggest_ebay_category");
  }
  if (summary.knownFacts.categoryId) {
    allowed.push("get_required_item_specifics");
  }
  if (
    summary.knownFacts.title &&
    summary.knownFacts.price == null &&
    summary.knownFacts.categoryId
  ) {
    allowed.push("estimate_market_price");
  }
  if (summary.draftId) {
    allowed.push("validate_listing_draft");
  }
  if (
    summary.draftId &&
    summary.validation.valid &&
    summary.sellerReadiness.completed
  ) {
    allowed.push("publish_listing");
  }
  return uniqueStrings(allowed);
}

function normalizeCondition(condition) {
  if (!condition) {
    return null;
  }
  if (ALLOWED_CONDITION_VALUES.includes(condition)) {
    return condition;
  }
  const mapped = LEGACY_CONDITION_MAP[String(condition).trim().toUpperCase()] || null;
  if (mapped && ALLOWED_CONDITION_VALUES.includes(mapped)) {
    return mapped;
  }
  throw new AppError({
    status: 400,
    code: "UNSUPPORTED_LISTING_CONDITION",
    message:
      "Planner and state machine only accept canonical listing condition values.",
    details: {
      condition,
      supportedConditions: ALLOWED_CONDITION_VALUES,
    },
  });
}

function createAgentStateMachine() {
  function summarize(input) {
    const draft = input.draft || {};
    const canonicalCondition = normalizeCondition(draft.condition);

    const validation = {
      valid: Boolean(input.validation?.valid),
      recommendedStatus: input.validation?.recommendedStatus || "draft",
      missingFields: uniqueStrings(input.validation?.missingFields || []),
      missingAspectNames: uniqueStrings(input.validation?.missingAspectNames || []),
      warnings: uniqueStrings(input.validation?.warnings || []),
    };

    const summary = {
      draftId: input.draftId || null,
      knownFacts: {
        title: draft.title || null,
        categoryId: draft.categoryId || null,
        condition: canonicalCondition,
        price:
          typeof draft.price === "number" && Number.isFinite(draft.price)
            ? draft.price
            : null,
        description: draft.description || null,
        itemSpecificKeys: Object.keys(draft.itemSpecifics || {}).sort(),
        photoCount: Array.isArray(draft.photos) ? draft.photos.length : 0,
      },
      validation,
      requiredAspectNames: uniqueStrings(input.requiredAspectNames || []),
      allowedConditionValues: ALLOWED_CONDITION_VALUES,
      allowedNextTools: [],
      sellerReadiness: {
        connected: true,
        completed: Boolean(input.sellerReadiness?.completed),
        hasMerchantLocation: Boolean(input.sellerReadiness?.hasMerchantLocation),
        hasPaymentPolicy: Boolean(input.sellerReadiness?.hasPaymentPolicy),
        hasReturnPolicy: Boolean(input.sellerReadiness?.hasReturnPolicy),
        hasFulfillmentPolicy: Boolean(input.sellerReadiness?.hasFulfillmentPolicy),
      },
    };

    summary.allowedNextTools = buildAllowedNextTools(
      summary,
      input.latestUserMessage
    );

    return summary;
  }

  function buildDeterministicPlan(summary, input = {}) {
    const latestUserMessage = String(input.latestUserMessage || "").trim();
    const itemQueryMessage = isGenericListingIntent(latestUserMessage)
      ? ""
      : latestUserMessage;
    const draftPatch = {};

    if (
      !summary.knownFacts.title &&
      latestUserMessage &&
      (!summary.draftId || summary.validation.missingFields.includes("title"))
    ) {
      draftPatch.title = latestUserMessage;
    }

    const recentCategoryResult = input.recentCategoryResult || null;
    if (
      !summary.knownFacts.categoryId &&
      recentCategoryResult?.bestSuggestion?.categoryId
    ) {
      draftPatch.categoryId = recentCategoryResult.bestSuggestion.categoryId;
    }

    const recentPricingResult = input.recentPricingResult || null;
    if (
      summary.knownFacts.price == null &&
      typeof recentPricingResult?.suggestedPrice === "number"
    ) {
      draftPatch.price = recentPricingResult.suggestedPrice;
    }

    let toolIntent = null;
    if (
      !summary.draftId &&
      summary.allowedNextTools.includes("create_listing_draft") &&
      latestUserMessage
    ) {
      toolIntent = {
        toolName: "create_listing_draft",
        args: {},
      };
    } else if (
      !summary.knownFacts.categoryId &&
      summary.allowedNextTools.includes("suggest_ebay_category") &&
      (itemQueryMessage || summary.knownFacts.title)
    ) {
      toolIntent = {
        toolName: "suggest_ebay_category",
        args: {
          query: itemQueryMessage || summary.knownFacts.title,
        },
      };
    } else if (
      summary.knownFacts.categoryId &&
      summary.allowedNextTools.includes("get_required_item_specifics")
    ) {
      toolIntent = {
        toolName: "get_required_item_specifics",
        args: {
          categoryId: summary.knownFacts.categoryId,
        },
      };
    } else if (
      summary.allowedNextTools.includes("estimate_market_price") &&
      summary.knownFacts.title
    ) {
      toolIntent = {
        toolName: "estimate_market_price",
        args: {
          query: summary.knownFacts.title,
        },
      };
    } else if (
      summary.allowedNextTools.includes("validate_listing_draft") &&
      summary.draftId
    ) {
      toolIntent = {
        toolName: "validate_listing_draft",
        args: {
          draftId: summary.draftId,
          requiredAspects: summary.requiredAspectNames,
        },
      };
    }

    const nextQuestion = buildDeterministicNextQuestion(summary);
    return {
      draftPatch,
      nextQuestion,
      toolIntent,
      reasonSummary: toolIntent
        ? `State machine selected ${toolIntent.toolName} as the next safe step.`
        : nextQuestion
          ? "State machine selected the next missing fact to ask for."
          : "State machine found no immediate next action.",
      doneForNow: !toolIntent && !nextQuestion && summary.validation.valid,
    };
  }

  return {
    ALLOWED_CONDITION_VALUES,
    buildDeterministicPlan,
    summarize,
  };
}

module.exports = {
  createAgentStateMachine,
  ALLOWED_CONDITION_VALUES,
};
