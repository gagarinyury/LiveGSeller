const { z } = require("zod");

const MARKETPLACE_LANGUAGE = {
  EBAY_US: "en-US",
  EBAY_GB: "en-GB",
  EBAY_FR: "fr-FR",
  EBAY_DE: "de-DE",
  EBAY_IT: "it-IT",
  EBAY_ES: "es-ES",
  EBAY_CA: "en-CA",
  EBAY_AU: "en-AU",
};

const getUserListingsInputSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
});

function getMarketplaceContext(config, seller, defaults) {
  const marketplaceId =
    defaults?.marketplaceId ||
    seller?.registrationMarketplaceId ||
    config.ebay.marketplaceId;

  return {
    marketplaceId,
    contentLanguage: MARKETPLACE_LANGUAGE[marketplaceId] || null,
  };
}

function extractListingId(offer) {
  return typeof offer?.listing?.listingId === "string"
    ? offer.listing.listingId
    : null;
}

function extractPriceSummary(offer) {
  if (typeof offer?.pricingSummary?.price?.value !== "string") {
    return { price: null, currency: null };
  }

  return {
    price: offer.pricingSummary.price.value,
    currency:
      typeof offer.pricingSummary.price.currency === "string"
        ? offer.pricingSummary.price.currency
        : null,
  };
}

function createGetUserListingsService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function list(rawInput, context = {}) {
    const input = getUserListingsInputSchema.parse(rawInput || {});
    const sessionId = context.sessionId;
    const seller = await sellerContextService.resolve(sessionId);
    const defaults = await onboardingService.getDefaults(sessionId);
    const marketplace = getMarketplaceContext(config, seller, defaults);
    const accessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);
    const inventoryResponse = await ebayClient.getInventoryItems(accessToken, {
      limit: input.limit,
      offset: input.offset,
      contentLanguage: marketplace.contentLanguage,
    });
    const inventoryItems = Array.isArray(inventoryResponse?.inventoryItems)
      ? inventoryResponse.inventoryItems
      : [];
    const offerResponses = await Promise.all(
      inventoryItems.map(async (inventoryItem) => {
        const sku = typeof inventoryItem?.sku === "string" ? inventoryItem.sku : null;
        if (!sku) {
          return null;
        }

        try {
          const response = await ebayClient.getOffers(accessToken, {
            marketplaceId: marketplace.marketplaceId,
            sku,
            limit: 25,
            offset: 0,
            contentLanguage: marketplace.contentLanguage,
          });
          const offers = Array.isArray(response?.offers) ? response.offers : [];
          return offers[0] || null;
        } catch (_error) {
          return null;
        }
      })
    );

    const items = inventoryItems.flatMap((inventoryItem, index) => {
      const offer = offerResponses[index];
      if (!offer) {
        return [];
      }

      const product = inventoryItem?.product || {};
      const imageUrls = Array.isArray(product.imageUrls) ? product.imageUrls : [];
      const sku = typeof inventoryItem?.sku === "string" ? inventoryItem.sku : null;
      const priceSummary = extractPriceSummary(offer);
      return [{
        offerId: String(offer?.offerId || ""),
        listingId: extractListingId(offer),
        sku,
        title:
          (typeof product.title === "string" && product.title.trim().length > 0
            ? product.title.trim()
            : null) ||
          (typeof offer?.listingDescription === "string"
            ? offer.listingDescription.split("\n")[0].trim() || "Untitled listing"
            : "Untitled listing"),
        status: typeof offer?.status === "string" ? offer.status : null,
        price: priceSummary.price,
        currency: priceSummary.currency,
        imageUrl: typeof imageUrls[0] === "string" ? imageUrls[0] : null,
      }];
    });

    const total =
      typeof inventoryResponse?.total === "number"
        ? inventoryResponse.total
        : input.offset + items.length;

    return {
      marketplaceId: marketplace.marketplaceId,
      items,
      total,
      limit: input.limit,
      offset: input.offset,
      hasPrev: input.offset > 0,
      hasNext: input.offset + items.length < total,
    };
  }

  return {
    list,
    getUserListingsInputSchema,
  };
}

module.exports = {
  createGetUserListingsService,
  getUserListingsInputSchema,
};
