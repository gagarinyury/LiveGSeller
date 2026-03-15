const { createToolAdapter } = require("../create-adapter");
const {
  getUserListingsInputSchema,
} = require("../../ebay/services/get-user-listings");
const {
  getUserListingsOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createGetUserListingsAdapter({ getUserListingsService }) {
  return createToolAdapter({
    name: "get_user_listings",
    description: "List the seller's current eBay offers and listings.",
    inputSchema: getUserListingsInputSchema,
    outputSchema: getUserListingsOutputSchema,
    async execute(args, context) {
      return getUserListingsService.list(args, context);
    },
  });
}

module.exports = {
  createGetUserListingsAdapter,
};
