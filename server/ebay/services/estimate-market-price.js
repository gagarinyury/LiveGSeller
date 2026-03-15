const { z } = require("zod");
const { getMarketplaceContext } = require("./normalized-listing");

const estimateMarketPriceInputSchema = z.object({
  query: z.string().trim().min(2).max(100),
  condition: z.string().trim().min(1).max(50).optional(),
  categoryId: z.string().trim().min(1).max(32).optional(),
  limit: z.coerce.number().int().min(1).max(10).default(8),
});

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function toBrowseCondition(condition) {
  if (!condition) {
    return null;
  }

  const normalized = condition.trim().toUpperCase();
  if (["NEW", "BRAND NEW", "NEW OTHER"].includes(normalized)) {
    return "NEW";
  }
  if (
    [
      "USED",
      "PREOWNED",
      "PRE-OWNED",
      "REFURBISHED",
      "OPEN BOX",
      "LIKE NEW",
    ].includes(normalized)
  ) {
    return "USED";
  }

  return null;
}

function computeMedian(sortedValues) {
  if (sortedValues.length === 0) {
    return null;
  }

  const middle = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 0) {
    return roundMoney((sortedValues[middle - 1] + sortedValues[middle]) / 2);
  }

  return roundMoney(sortedValues[middle]);
}

function createEstimateMarketPriceService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function estimate(rawInput, context = {}) {
    const input = estimateMarketPriceInputSchema.parse(rawInput);
    const warnings = [];
    const conditionFilter = toBrowseCondition(input.condition);

    if (input.condition && !conditionFilter) {
      warnings.push(
        `Condition '${input.condition}' was not mapped to an eBay Browse filter and was ignored.`
      );
    }

    const accessToken = await ebayAuthGateway.getApplicationAccessToken();
    const safeConfig = config || { ebay: { marketplaceId: null } };
    const seller = context.sessionId
      ? await sellerContextService.resolve(context.sessionId)
      : null;
    const defaults = context.sessionId
      ? await onboardingService.getDefaults(context.sessionId)
      : null;
    const marketplace = getMarketplaceContext(
      safeConfig,
      seller,
      defaults?.defaults
    );
    const search = await ebayClient.searchBrowseListings(accessToken, {
      query: input.query,
      categoryId: input.categoryId,
      conditionFilter,
      limit: input.limit,
      ...(marketplace.marketplaceId
        ? { marketplaceId: marketplace.marketplaceId }
        : {}),
    });

    const comparables = (search?.itemSummaries || [])
      .map((item) => {
        const numericPrice = Number(item?.price?.value);
        if (!Number.isFinite(numericPrice)) {
          return null;
        }

        return {
          title: item.title || "Untitled eBay listing",
          price: roundMoney(numericPrice),
          itemWebUrl: item.itemWebUrl || null,
          condition: item.condition || null,
          currency: item.price?.currency || null,
        };
      })
      .filter(Boolean);

    if (comparables.length === 0) {
      warnings.push("No active fixed-price eBay listings matched this query.");
      return {
        query: input.query,
        currency: null,
        suggestedPrice: null,
        medianPrice: null,
        lowPrice: null,
        highPrice: null,
        sampleSize: 0,
        source: "ebay_active_listings",
        comparables: [],
        warnings,
      };
    }

    const sortedPrices = comparables
      .map((item) => item.price)
      .sort((left, right) => left - right);

    const currency = comparables.find((item) => item.currency)?.currency || null;
    const medianPrice = computeMedian(sortedPrices);
    const lowPrice = roundMoney(sortedPrices[0]);
    const highPrice = roundMoney(sortedPrices[sortedPrices.length - 1]);

    return {
      query: input.query,
      marketplaceId: marketplace.marketplaceId,
      currency,
      suggestedPrice: medianPrice,
      medianPrice,
      lowPrice,
      highPrice,
      sampleSize: comparables.length,
      source: "ebay_active_listings",
      comparables: comparables.map(({ currency: _currency, ...item }) => item),
      warnings,
    };
  }

  return {
    estimate,
    estimateMarketPriceInputSchema,
  };
}

module.exports = {
  createEstimateMarketPriceService,
  estimateMarketPriceInputSchema,
};
