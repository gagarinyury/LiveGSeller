const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { flowStateSchema } = require("../live-flow-service");

const startOrContinueListingInputSchema = z.object({
  intentText: z.string().trim().min(1),
  draftId: z.string().trim().min(1).optional(),
});

function createStartOrContinueListingAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "start_or_continue_listing",
    description:
      "Start a new listing or continue an existing draft from the user's spoken intent.",
    inputSchema: startOrContinueListingInputSchema,
    outputSchema: flowStateSchema,
    async execute(args, context) {
      return liveFlowService.startOrContinueListing(args, context);
    },
  });
}

module.exports = {
  createStartOrContinueListingAdapter,
  startOrContinueListingInputSchema,
};
