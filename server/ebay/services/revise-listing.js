const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { listingDraftPatchSchema } = require("../../lib/listing-draft-schema");
const { buildDraftFromInventoryAndOffer, normalizeListing } = require("./normalized-listing");
const { mergeDraft } = require("./update-listing-draft");

const reviseListingInputSchema = z.object({
  offerId: z.string().trim().min(1),
  draftId: z.string().trim().min(1).optional(),
  patch: listingDraftPatchSchema.optional(),
  confirmed: z.boolean().default(false),
});

function createReviseListingService({
  listingDraftStore,
  validateListingDraftService,
  resolveSellerSetupService,
  listingResolutionService,
  mapListingDraftToEbayService,
  ebayClient,
}) {
  async function revise(rawInput, context = {}) {
    const input = reviseListingInputSchema.parse(rawInput || {});
    if (!input.confirmed) {
      throw new AppError({
        status: 400,
        code: "REVISE_CONFIRMATION_REQUIRED",
        message: "revise_listing requires explicit confirmed=true.",
      });
    }

    const resolved = await listingResolutionService.resolve(
      { offerId: input.offerId },
      context
    );
    const sellerSetup = await resolveSellerSetupService.resolve(context.sessionId);
    const baseDraft = buildDraftFromInventoryAndOffer(
      resolved.inventoryItem,
      resolved.offer
    );

    let nextDraft = baseDraft;
    let linkedDraftId = null;
    let linkedDraftRecord = null;

    if (input.draftId) {
      const record = await listingDraftStore.getById(input.draftId);
      if (!record || record.sellerKey !== context.sellerKey) {
        throw new AppError({
          status: 404,
          code: "LISTING_DRAFT_NOT_FOUND",
          message: "Listing draft not found for revise flow.",
        });
      }
      nextDraft = record.draft;
      linkedDraftId = record.draftId;
      linkedDraftRecord = record;
    }

    if (input.patch) {
      nextDraft = mergeDraft(nextDraft, input.patch);
    }

    const validation = await validateListingDraftService.validate(
      {
        draft: nextDraft,
        requiredAspects: [],
      },
      context
    );

    if (!validation.valid) {
      throw new AppError({
        status: 400,
        code: "LISTING_DRAFT_INVALID",
        message: "Listing draft must validate before revise.",
        details: validation,
      });
    }

    const { inventoryItemPayload, offerPayload } = mapListingDraftToEbayService.map({
      draft: validation.draft,
      sellerSetup,
      existingSku: resolved.inventoryItem.sku,
    });

    await ebayClient.createOrReplaceInventoryItem(
      resolved.accessToken,
      resolved.inventoryItem.sku,
      inventoryItemPayload,
      {
        contentLanguage: sellerSetup.contentLanguage,
      }
    );

    await ebayClient.updateOffer(
      resolved.accessToken,
      input.offerId,
      offerPayload,
      {
        contentLanguage: sellerSetup.contentLanguage,
      }
    );

    const refreshedOffer = await ebayClient.getOffer(
      resolved.accessToken,
      input.offerId,
      {
        contentLanguage: sellerSetup.contentLanguage,
      }
    );
    const refreshedInventoryItem = await ebayClient.getInventoryItem(
      resolved.accessToken,
      resolved.inventoryItem.sku,
      {
        contentLanguage: sellerSetup.contentLanguage,
      }
    );

    const normalizedListing = normalizeListing(
      refreshedInventoryItem,
      refreshedOffer,
      sellerSetup
    );

    if (linkedDraftId) {
      await listingDraftStore.update(linkedDraftId, context.sellerKey, () => ({
        draft: {
          ...validation.draft,
          status: "published",
        },
        status: "published",
        offerId: input.offerId,
        listingId: normalizedListing.listingId,
        sku: normalizedListing.sku,
        publishedAt: linkedDraftRecord?.publishedAt || new Date().toISOString(),
      }));
    }

    return {
      revised: true,
      draftId: linkedDraftId,
      ...normalizedListing,
    };
  }

  return {
    revise,
    reviseListingInputSchema,
  };
}

module.exports = {
  createReviseListingService,
  reviseListingInputSchema,
};
