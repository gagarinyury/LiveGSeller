const { createToolAdapter } = require("../create-adapter");
const {
  draftIdentifierSchema,
} = require("../../ebay/services/listing-draft-lifecycle");
const {
  getListingDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createGetListingDraftAdapter({ listingDraftLifecycleService }) {
  return createToolAdapter({
    name: "get_listing_draft",
    description: "Load one saved listing draft by draftId.",
    inputSchema: draftIdentifierSchema,
    outputSchema: getListingDraftOutputSchema,
    async execute(args, context) {
      return listingDraftLifecycleService.get(args, context);
    },
  });
}

module.exports = {
  createGetListingDraftAdapter,
};
