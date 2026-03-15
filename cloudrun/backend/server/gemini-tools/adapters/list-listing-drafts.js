const { createToolAdapter } = require("../create-adapter");
const {
  listListingDraftsInputSchema,
} = require("../../ebay/services/listing-draft-lifecycle");
const {
  listListingDraftsOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createListListingDraftsAdapter({ listingDraftLifecycleService }) {
  return createToolAdapter({
    name: "list_listing_drafts",
    description: "List seller-owned listing drafts.",
    inputSchema: listListingDraftsInputSchema,
    outputSchema: listListingDraftsOutputSchema,
    async execute(args, context) {
      return listingDraftLifecycleService.list(args, context);
    },
  });
}

module.exports = {
  createListListingDraftsAdapter,
};
