const { emptyListingDraft } = require("../lib/listing-draft-schema");
const { AppError } = require("../lib/app-error");

function extractRecentToolResult(events, toolName) {
  const match = events.find(
    (event) =>
      event.eventType === "tool_succeeded" &&
      event.toolName === toolName &&
      event.payload &&
      typeof event.payload === "object" &&
      "result" in event.payload
  );
  return match?.payload?.result || null;
}

function createAgentContextBuilder({
  listingDraftStore,
  mediaAssetStore,
  onboardingService,
  requiredItemSpecificsService,
  toolAuditLogger,
}) {
  async function build(rawInput, context) {
    const draftRecord = rawInput.draftId
      ? await listingDraftStore.getById(rawInput.draftId)
      : null;
    if (rawInput.draftId && (!draftRecord || draftRecord.sellerKey !== context.sellerKey)) {
      throw new AppError({
        status: 404,
        code: "LISTING_DRAFT_NOT_FOUND",
        message: "Listing draft not found for agent planning.",
        details: {
          draftId: rawInput.draftId,
        },
      });
    }
    const draft =
      draftRecord && draftRecord.sellerKey === context.sellerKey
        ? draftRecord.draft
        : { ...emptyListingDraft };

    const readiness = await onboardingService.getStatus(context.sessionId);
    const recentEvents = await toolAuditLogger.listBySeller(context.sellerKey, {
      traceId: rawInput.traceId,
      draftId: rawInput.draftId,
      limit: 100,
    });

    let requiredAspectNames = [];
    if (draft.categoryId) {
      try {
        const specifics = await requiredItemSpecificsService.getForCategory(
          { categoryId: draft.categoryId },
          context
        );
        requiredAspectNames = (specifics.requiredAspects || []).map((aspect) => aspect.name);
      } catch (_error) {
        requiredAspectNames = [];
      }
    }

    const recentPricingResult =
      rawInput.recentToolName === "estimate_market_price"
        ? rawInput.recentToolResult || null
        : extractRecentToolResult(recentEvents, "estimate_market_price");
    const recentCategoryResult =
      rawInput.recentToolName === "suggest_ebay_category"
        ? rawInput.recentToolResult || null
        : extractRecentToolResult(recentEvents, "suggest_ebay_category");

    const mediaAssets = draftRecord
      ? (await mediaAssetStore.listBySeller(context.sellerKey)).filter(
          (asset) => asset.draftId === draftRecord.draftId
        )
      : [];

    return {
      draftId: draftRecord?.draftId || rawInput.draftId || null,
      draft,
      validation: draftRecord?.validation || {
        valid: false,
        recommendedStatus: "draft",
        missingFields: [],
        missingAspectNames: [],
        warnings: [],
      },
      requiredAspectNames,
      mediaAssets,
      sellerReadiness: {
        completed: Boolean(readiness.completed),
        hasMerchantLocation: Boolean(readiness.ebayReadiness?.hasMerchantLocation),
        hasPaymentPolicy: Boolean(readiness.ebayReadiness?.hasPaymentPolicy),
        hasReturnPolicy: Boolean(readiness.ebayReadiness?.hasReturnPolicy),
        hasFulfillmentPolicy: Boolean(readiness.ebayReadiness?.hasFulfillmentPolicy),
      },
      latestUserMessage: rawInput.latestUserMessage || null,
      latestModelMessage: rawInput.latestModelMessage || null,
      conversation: rawInput.conversation || [],
      recentToolName: rawInput.recentToolName || null,
      recentToolResult: rawInput.recentToolResult || null,
      recentPricingResult,
      recentCategoryResult,
      recentEvents,
    };
  }

  return {
    build,
  };
}

module.exports = {
  createAgentContextBuilder,
};
