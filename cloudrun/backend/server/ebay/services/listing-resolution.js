const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { getMarketplaceContext } = require("./normalized-listing");

const listingReferenceSchema = z
  .object({
    offerId: z.string().trim().min(1).optional(),
    listingId: z.string().trim().min(1).optional(),
  })
  .refine((value) => Boolean(value.offerId || value.listingId), {
    message: "Provide offerId or listingId.",
    path: ["offerId"],
  });

async function findOfferByListingId({
  ebayClient,
  accessToken,
  marketplace,
  targetListingId,
}) {
  const limit = 100;
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const inventoryResponse = await ebayClient.getInventoryItems(accessToken, {
      limit,
      offset,
      contentLanguage: marketplace.contentLanguage,
    });
    const inventoryItems = Array.isArray(inventoryResponse?.inventoryItems)
      ? inventoryResponse.inventoryItems
      : [];
    total =
      typeof inventoryResponse?.total === "number"
        ? inventoryResponse.total
        : offset + inventoryItems.length;

    for (const inventoryItem of inventoryItems) {
      const sku =
        typeof inventoryItem?.sku === "string" ? inventoryItem.sku : null;
      if (!sku) {
        continue;
      }
      const offersResponse = await ebayClient.getOffers(accessToken, {
        marketplaceId: marketplace.marketplaceId,
        sku,
        limit: 25,
        offset: 0,
        contentLanguage: marketplace.contentLanguage,
      });
      const offers = Array.isArray(offersResponse?.offers)
        ? offersResponse.offers
        : [];
      const matchingOffer = offers.find(
        (offer) => offer?.listing?.listingId === targetListingId
      );
      if (matchingOffer) {
        return {
          offer: matchingOffer,
          inventoryItem,
        };
      }
    }

    if (inventoryItems.length === 0) {
      break;
    }
    offset += inventoryItems.length;
  }

  return null;
}

function createListingResolutionService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function resolve(rawInput, context = {}) {
    const input = listingReferenceSchema.parse(rawInput || {});
    const sessionId = context.sessionId;
    const seller = await sellerContextService.resolve(sessionId);
    const defaults = await onboardingService.getDefaults(sessionId);
    const marketplace = getMarketplaceContext(config, seller, defaults?.defaults);
    const accessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);

    if (input.offerId) {
      const offer = await ebayClient.getOffer(accessToken, input.offerId, {
        contentLanguage: marketplace.contentLanguage,
      });
      const sku = typeof offer?.sku === "string" ? offer.sku : null;
      if (!sku) {
        throw new AppError({
          status: 502,
          code: "EBAY_OFFER_SKU_MISSING",
          message: "eBay offer response did not include a sku.",
          details: {
            offerId: input.offerId,
          },
        });
      }

      const inventoryItem = await ebayClient.getInventoryItem(accessToken, sku, {
        contentLanguage: marketplace.contentLanguage,
      });

      return {
        seller,
        defaults: defaults?.defaults || null,
        marketplace,
        accessToken,
        offer,
        inventoryItem,
      };
    }

    const matched = await findOfferByListingId({
      ebayClient,
      accessToken,
      marketplace,
      targetListingId: input.listingId,
    });

    if (!matched) {
      throw new AppError({
        status: 404,
        code: "LISTING_NOT_FOUND",
        message: "No listing matched the provided listingId for this seller.",
        details: {
          listingId: input.listingId,
        },
      });
    }

    return {
      seller,
      defaults: defaults?.defaults || null,
      marketplace,
      accessToken,
      offer: matched.offer,
      inventoryItem: matched.inventoryItem,
    };
  }

  return {
    listingReferenceSchema,
    resolve,
  };
}

module.exports = {
  createListingResolutionService,
  listingReferenceSchema,
};
