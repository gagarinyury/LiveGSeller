const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { flowStateSchema } = require("../live-flow-service");
const {
  normalizeApplyListingEditArgs,
} = require("../live-input-normalizers");

const applyListingEditInputSchema = z.object({
  draftId: z.string().trim().min(1),
  editText: z.string().trim().min(1),
});

function createApplyListingEditAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "apply_listing_edit",
    description:
      "Apply a user-requested edit to the current listing draft and return the updated review state.",
    inputSchema: applyListingEditInputSchema,
    outputSchema: flowStateSchema,
    normalizeInput: normalizeApplyListingEditArgs,
    async execute(args, context) {
      return liveFlowService.applyListingEdit(args, context);
    },
  });
}

module.exports = {
  createApplyListingEditAdapter,
  applyListingEditInputSchema,
};
