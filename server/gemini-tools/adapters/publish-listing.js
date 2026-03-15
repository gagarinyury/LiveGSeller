const { createToolAdapter } = require("../create-adapter");
const {
  publishListingInputSchema,
} = require("../../ebay/services/publish-listing");
const {
  publishListingOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createPublishListingAdapter({ publishListingService }) {
  return createToolAdapter({
    name: "publish_listing",
    description: "Publish a validated listing draft to eBay.",
    inputSchema: publishListingInputSchema,
    outputSchema: publishListingOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "Publish listing",
        summary: args.draftId
          ? `Publish draft ${args.draftId} to eBay`
          : "Publish this listing to eBay",
        args,
      };
    },
    async execute(args, context) {
      return publishListingService.publish(args, context);
    },
  });
}

module.exports = {
  createPublishListingAdapter,
};
