const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { flowStateSchema } = require("../live-flow-service");
const {
  normalizeRequestPublishReviewArgs,
} = require("../live-input-normalizers");

const requestPublishReviewInputSchema = z.object({
  draftId: z.string().trim().min(1),
});

function createRequestPublishReviewAdapter({ liveFlowService }) {
  return createToolAdapter({
    name: "request_publish_review",
    description:
      "Ask the backend to validate the current draft and return a publish review summary.",
    inputSchema: requestPublishReviewInputSchema,
    outputSchema: flowStateSchema,
    normalizeInput: normalizeRequestPublishReviewArgs,
    async execute(args, context) {
      return liveFlowService.requestPublishReview(args, context);
    },
  });
}

module.exports = {
  createRequestPublishReviewAdapter,
  requestPublishReviewInputSchema,
};
