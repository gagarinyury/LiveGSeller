const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { publishListingOutputSchema } = require("../../lib/tool-contract-schemas");

const confirmPublishListingInputSchema = z.object({
  draftId: z.string().trim().min(1),
  confirmed: z.boolean().default(false),
});

function createConfirmPublishListingAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "confirm_publish_listing",
    description:
      "Publish the current draft after the user explicitly confirms the action.",
    inputSchema: confirmPublishListingInputSchema,
    outputSchema: publishListingOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "Publish listing",
        summary: "This will publish the current eBay draft.",
        args,
      };
    },
    async execute(args, context) {
      return liveFlowService.confirmPublishListing(args, context);
    },
  });
}

module.exports = {
  createConfirmPublishListingAdapter,
  confirmPublishListingInputSchema,
};
