const { createToolAdapter } = require("../create-adapter");
const {
  validateListingDraftInputSchema,
} = require("../../ebay/services/validate-listing-draft");
const {
  validateListingDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createValidateListingDraftAdapter({ validateListingDraftService }) {
  return createToolAdapter({
    name: "validate_listing_draft",
    description: "Validate a listing draft and return missing fields or warnings.",
    inputSchema: validateListingDraftInputSchema,
    outputSchema: validateListingDraftOutputSchema,
    async execute(args, context) {
      return validateListingDraftService.validate(args, context);
    },
  });
}

module.exports = {
  createValidateListingDraftAdapter,
};
