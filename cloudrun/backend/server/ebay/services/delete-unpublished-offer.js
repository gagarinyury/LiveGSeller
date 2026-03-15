const { z } = require("zod");
const { AppError } = require("../../lib/app-error");

const deleteUnpublishedOfferInputSchema = z.object({
  offerId: z.string().trim().min(1),
  confirmed: z.boolean().default(false),
});

function createDeleteUnpublishedOfferService({
  listingDraftStore,
  listingResolutionService,
  ebayClient,
}) {
  async function remove(rawInput, context = {}) {
    const input = deleteUnpublishedOfferInputSchema.parse(rawInput || {});
    if (!input.confirmed) {
      throw new AppError({
        status: 400,
        code: "DELETE_CONFIRMATION_REQUIRED",
        message: "delete_unpublished_offer requires explicit confirmed=true.",
      });
    }

    const resolved = await listingResolutionService.resolve(
      { offerId: input.offerId },
      context
    );
    const currentStatus =
      typeof resolved.offer?.status === "string" ? resolved.offer.status : null;

    if (currentStatus !== "UNPUBLISHED") {
      throw new AppError({
        status: 400,
        code: "OFFER_NOT_UNPUBLISHED",
        message: "Only unpublished offers can be deleted.",
        details: {
          offerId: input.offerId,
          status: currentStatus,
        },
      });
    }

    await ebayClient.deleteOffer(resolved.accessToken, input.offerId, {
      contentLanguage: resolved.marketplace.contentLanguage,
    });

    const records = await listingDraftStore.listBySeller(context.sellerKey, {
      includeArchived: true,
    });
    const linkedDraft = records.find((record) => record.offerId === input.offerId);
    if (linkedDraft) {
      await listingDraftStore.update(linkedDraft.draftId, context.sellerKey, () => ({
        status: "archived",
      }));
    }

    return {
      deleted: true,
      offerId: input.offerId,
      sku: resolved.inventoryItem?.sku || null,
      archivedDraftId: linkedDraft?.draftId || null,
    };
  }

  return {
    remove,
    deleteUnpublishedOfferInputSchema,
  };
}

module.exports = {
  createDeleteUnpublishedOfferService,
  deleteUnpublishedOfferInputSchema,
};
