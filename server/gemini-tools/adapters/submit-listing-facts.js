const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { flowStateSchema } = require("../live-flow-service");
const {
  normalizeSubmitListingFactsArgs,
} = require("../live-input-normalizers");

const submitListingFactsInputSchema = z.object({
  draftId: z.string().trim().min(1),
  factsText: z.string().trim().min(1),
  observedTitle: z.string().trim().min(1).optional(),
  observedCondition: z.string().trim().min(1).optional(),
});

function createSubmitListingFactsAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "submit_listing_facts",
    description:
      "Submit raw facts from the conversation or camera so the backend can normalize and update the draft.",
    inputSchema: submitListingFactsInputSchema,
    outputSchema: flowStateSchema,
    normalizeInput: normalizeSubmitListingFactsArgs,
    async execute(args, context) {
      return liveFlowService.submitListingFacts(args, context);
    },
  });
}

module.exports = {
  createSubmitListingFactsAdapter,
  submitListingFactsInputSchema,
};
