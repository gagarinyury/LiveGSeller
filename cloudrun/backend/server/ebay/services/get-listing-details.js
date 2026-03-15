const { normalizeListing } = require("./normalized-listing");

function createGetListingDetailsService({
  resolveSellerSetupService,
  listingResolutionService,
}) {
  async function get(rawInput, context = {}) {
    const resolved = await listingResolutionService.resolve(rawInput, context);
    const sellerSetup = await resolveSellerSetupService.resolve(context.sessionId);
    return normalizeListing(resolved.inventoryItem, resolved.offer, sellerSetup);
  }

  return {
    get,
  };
}

module.exports = {
  createGetListingDetailsService,
};
