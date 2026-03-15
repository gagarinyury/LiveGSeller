const { createToolAdapter } = require("../create-adapter");
const {
  createListingDraftInputSchema,
} = require("../../ebay/services/listing-draft-lifecycle");
const {
  getListingDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createCreateListingDraftAdapter({ listingDraftLifecycleService }) {
  return createToolAdapter({
    name: "create_listing_draft",
    description: "Create a new seller-owned listing draft.",
    inputSchema: createListingDraftInputSchema,
    outputSchema: getListingDraftOutputSchema,
    async execute(args, context) {
      const created = await listingDraftLifecycleService.create(args, context);
      return listingDraftLifecycleService.get(
        { draftId: created.draftId },
        context
      );
    },
  });
}

module.exports = {
  createCreateListingDraftAdapter,
};
