const { createToolAdapter } = require("../create-adapter");
const {
  endListingInputSchema,
} = require("../../ebay/services/end-listing");
const {
  endListingOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createEndListingAdapter({ endListingService }) {
  return createToolAdapter({
    name: "end_listing",
    description: "Withdraw a published eBay offer.",
    inputSchema: endListingInputSchema,
    outputSchema: endListingOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "End listing",
        summary: `Withdraw published offer ${args.offerId}`,
        args,
      };
    },
    async execute(args, context) {
      return endListingService.end(args, context);
    },
  });
}

module.exports = {
  createEndListingAdapter,
};
