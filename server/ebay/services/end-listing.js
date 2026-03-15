const { z } = require("zod");
const { AppError } = require("../../lib/app-error");

const endListingInputSchema = z.object({
  offerId: z.string().trim().min(1),
  confirmed: z.boolean().default(false),
});

function createEndListingService({ listingResolutionService, ebayClient }) {
  async function end(rawInput, context = {}) {
    const input = endListingInputSchema.parse(rawInput || {});
    if (!input.confirmed) {
      throw new AppError({
        status: 400,
        code: "END_CONFIRMATION_REQUIRED",
        message: "end_listing requires explicit confirmed=true.",
      });
    }

    const resolved = await listingResolutionService.resolve(
      { offerId: input.offerId },
      context
    );
    const currentStatus =
      typeof resolved.offer?.status === "string" ? resolved.offer.status : null;

    if (currentStatus !== "PUBLISHED") {
      throw new AppError({
        status: 400,
        code: "OFFER_NOT_PUBLISHED",
        message: "Only published offers can be withdrawn.",
        details: {
          offerId: input.offerId,
          status: currentStatus,
        },
      });
    }

    await ebayClient.withdrawOffer(resolved.accessToken, input.offerId, {
      contentLanguage: resolved.marketplace.contentLanguage,
    });
    const refreshedOffer = await ebayClient.getOffer(
      resolved.accessToken,
      input.offerId,
      {
        contentLanguage: resolved.marketplace.contentLanguage,
      }
    );

    return {
      withdrawn: true,
      offerId: input.offerId,
      listingId:
        typeof refreshedOffer?.listing?.listingId === "string"
          ? refreshedOffer.listing.listingId
          : typeof resolved.offer?.listing?.listingId === "string"
            ? resolved.offer.listing.listingId
            : null,
      sku: resolved.inventoryItem?.sku || null,
      status: refreshedOffer?.status || null,
    };
  }

  return {
    end,
    endListingInputSchema,
  };
}

module.exports = {
  createEndListingService,
  endListingInputSchema,
};
