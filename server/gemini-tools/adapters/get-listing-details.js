const { createToolAdapter } = require("../create-adapter");
const {
  listingReferenceSchema,
} = require("../../ebay/services/listing-resolution");
const {
  listingDetailsOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createGetListingDetailsAdapter({ getListingDetailsService }) {
  return createToolAdapter({
    name: "get_listing_details",
    description: "Load one eBay listing or offer in a normalized draft-like shape.",
    inputSchema: listingReferenceSchema,
    outputSchema: listingDetailsOutputSchema,
    async execute(args, context) {
      return getListingDetailsService.get(args, context);
    },
  });
}

module.exports = {
  createGetListingDetailsAdapter,
};
