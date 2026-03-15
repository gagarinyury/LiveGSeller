const { createToolAdapter } = require("../create-adapter");
const {
  reviseListingInputSchema,
} = require("../../ebay/services/revise-listing");
const {
  reviseListingOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createReviseListingAdapter({ reviseListingService }) {
  return createToolAdapter({
    name: "revise_listing",
    description: "Revise an existing eBay offer with a validated patch.",
    inputSchema: reviseListingInputSchema,
    outputSchema: reviseListingOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "Revise listing",
        summary: `Revise offer ${args.offerId}`,
        args,
      };
    },
    async execute(args, context) {
      return reviseListingService.revise(args, context);
    },
  });
}

module.exports = {
  createReviseListingAdapter,
};
