const { z } = require("zod");
const { createToolAdapter } = require("../create-adapter");
const { flowStateSchema } = require("../live-flow-service");
const {
  normalizeSubmitListingFactsArgs,
} = require("../live-input-normalizers");
const { itemSpecificValueSchema } = require("../../lib/listing-draft-schema");

const structuredPriceSchema = z.union([
  z.number().nonnegative(),
  z.object({
    value: z.number().nonnegative(),
    currency: z.string().trim().min(1).optional(),
  }),
]);

const structuredFactsSchema = z
  .object({
    title: z.string().trim().min(1).optional(),
    description: z.string().trim().min(1).optional(),
    categoryId: z.string().trim().min(1).optional(),
    condition: z.string().trim().min(1).optional(),
    price: structuredPriceSchema.optional(),
    itemSpecifics: z.record(z.string(), itemSpecificValueSchema).optional(),
  })
  .passthrough();

const factsValueSchema = z.union([
  structuredFactsSchema,
  z.string().trim().min(1),
  z.array(z.string().trim().min(1)),
]);

const submitListingFactsInputSchema = z.object({
  draftId: z.string().trim().min(1),
  factsText: z.string().trim().min(1).optional(),
  observedTitle: z.string().trim().min(1).optional(),
  observedCondition: z.string().trim().min(1).optional(),
  facts: factsValueSchema.optional(),
}).superRefine((value, ctx) => {
  const hasFactsText =
    typeof value.factsText === "string" && value.factsText.trim().length > 0;
  const hasObservedTitle =
    typeof value.observedTitle === "string" &&
    value.observedTitle.trim().length > 0;
  const hasObservedCondition =
    typeof value.observedCondition === "string" &&
    value.observedCondition.trim().length > 0;
  const hasFactsObject =
    value.facts && typeof value.facts === "object" && Object.keys(value.facts).length > 0;

  if (hasFactsText || hasObservedTitle || hasObservedCondition || hasFactsObject) {
    return;
  }

  ctx.addIssue({
    code: "custom",
    path: ["factsText"],
    message:
      "submit_listing_facts requires factsText, observed hints, or a structured facts object.",
  });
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
