const { createToolAdapter } = require("../create-adapter");
const {
  updateListingDraftInputSchema,
} = require("../../ebay/services/update-listing-draft");
const {
  updateListingDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createUpdateListingDraftAdapter({ updateListingDraftService }) {
  return createToolAdapter({
    name: "update_listing_draft",
    description: "Merge a patch into an existing listing draft or ad hoc draft.",
    inputSchema: updateListingDraftInputSchema,
    outputSchema: updateListingDraftOutputSchema,
    async execute(args, context) {
      return updateListingDraftService.update(args, context);
    },
  });
}

module.exports = {
  createUpdateListingDraftAdapter,
};
