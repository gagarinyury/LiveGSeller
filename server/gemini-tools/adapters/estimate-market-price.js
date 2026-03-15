const { createToolAdapter } = require("../create-adapter");
const {
  estimateMarketPriceInputSchema,
} = require("../../ebay/services/estimate-market-price");
const {
  estimateMarketPriceOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createEstimateMarketPriceAdapter({ estimateMarketPriceService }) {
  return createToolAdapter({
    name: "estimate_market_price",
    description: "Estimate a listing price from current active eBay listings.",
    inputSchema: estimateMarketPriceInputSchema,
    outputSchema: estimateMarketPriceOutputSchema,
    async execute(args, context) {
      return estimateMarketPriceService.estimate(args, context);
    },
  });
}

module.exports = {
  createEstimateMarketPriceAdapter,
};
