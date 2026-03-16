const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const {
  endListingOutputSchema,
  publishListingOutputSchema,
  reviseListingOutputSchema,
} = require("../../lib/tool-contract-schemas");

const confirmPublishListingInputSchema = z.object({
  draftId: z.string().trim().min(1),
  confirmed: z.boolean().default(false),
});

const confirmPublishListingOutputSchema = z.union([
  publishListingOutputSchema,
  reviseListingOutputSchema,
  endListingOutputSchema,
]);

function createConfirmPublishListingAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "confirm_publish_listing",
    description:
      "Confirm the currently staged publish, revise, or end action for the listing.",
    inputSchema: confirmPublishListingInputSchema,
    outputSchema: confirmPublishListingOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "Confirm listing action",
        summary:
          "This will apply the currently staged publish, revise, or end action.",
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
  confirmPublishListingOutputSchema,
};
