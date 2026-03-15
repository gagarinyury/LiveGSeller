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

const INVENTORY_TO_DRAFT_CONDITION = {
  NEW: "new",
  LIKE_NEW: "open_box",
  USED_EXCELLENT: "used_excellent",
  USED_VERY_GOOD: "used_very_good",
  USED_GOOD: "used_good",
  USED_ACCEPTABLE: "used_fair",
  FOR_PARTS_OR_NOT_WORKING: "for_parts",
};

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
  const rawValue = offer?.pricingSummary?.price?.value;
  const rawCurrency = offer?.pricingSummary?.price?.currency;
  return {
    price: rawValue == null ? null : String(rawValue),
    currency: typeof rawCurrency === "string" ? rawCurrency : null,
  };
}

function buildDraftFromInventoryAndOffer(inventoryItem, offer) {
  const product = inventoryItem?.product || {};
  const aspects = product?.aspects || {};
  const itemSpecifics = Object.fromEntries(
    Object.entries(aspects).flatMap(([key, values]) => {
      if (!Array.isArray(values) || values.length === 0) {
        return [];
      }
      return [[key, values[0]]];
    })
  );
  const priceSummary = extractPriceSummary(offer);
  const imageUrls = Array.isArray(product?.imageUrls) ? product.imageUrls : [];
  return {
    itemType: typeof inventoryItem?.condition === "string" ? "listing" : null,
    title: typeof product?.title === "string" ? product.title : "",
    condition: INVENTORY_TO_DRAFT_CONDITION[inventoryItem?.condition] || null,
    price:
      priceSummary.price === null || Number.isNaN(Number(priceSummary.price))
        ? null
        : Number(priceSummary.price),
    quantity:
      Number(
        inventoryItem?.availability?.shipToLocationAvailability?.quantity || 1
      ) || 1,
    categoryId:
      typeof offer?.categoryId === "string" ? offer.categoryId : null,
    itemSpecifics,
    photos: imageUrls.filter((value) => typeof value === "string"),
    description:
      typeof offer?.listingDescription === "string"
        ? offer.listingDescription
        : typeof product?.description === "string"
          ? product.description
          : "",
    shipping: {},
    status: typeof offer?.status === "string" && offer.status === "PUBLISHED"
      ? "published"
      : "draft",
  };
}

function normalizeListing(inventoryItem, offer, sellerSetup = null) {
  const priceSummary = extractPriceSummary(offer);
  const draft = buildDraftFromInventoryAndOffer(inventoryItem, offer);
  return {
    offerId: typeof offer?.offerId === "string" ? offer.offerId : null,
    listingId: extractListingId(offer),
    sku: typeof inventoryItem?.sku === "string" ? inventoryItem.sku : null,
    marketplaceId:
      typeof offer?.marketplaceId === "string"
        ? offer.marketplaceId
        : sellerSetup?.marketplaceId || null,
    title: draft.title || "Untitled listing",
    status: typeof offer?.status === "string" ? offer.status : null,
    price: priceSummary.price,
    currency: priceSummary.currency,
    imageUrl: draft.photos[0] || null,
    draft,
    sellerSetup: sellerSetup
      ? {
          marketplaceId: sellerSetup.marketplaceId || null,
          merchantLocationKey: sellerSetup.merchantLocationKey || null,
          paymentPolicyId: sellerSetup.paymentPolicyId || null,
          returnPolicyId: sellerSetup.returnPolicyId || null,
          fulfillmentPolicyId: sellerSetup.fulfillmentPolicyId || null,
        }
      : null,
  };
}

module.exports = {
  buildDraftFromInventoryAndOffer,
  extractListingId,
  extractPriceSummary,
  getMarketplaceContext,
  normalizeListing,
};
