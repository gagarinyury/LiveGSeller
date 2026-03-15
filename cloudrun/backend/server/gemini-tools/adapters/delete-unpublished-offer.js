const { createToolAdapter } = require("../create-adapter");
const {
  deleteUnpublishedOfferInputSchema,
} = require("../../ebay/services/delete-unpublished-offer");
const {
  deleteUnpublishedOfferOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createDeleteUnpublishedOfferAdapter({
  deleteUnpublishedOfferService,
}) {
  return createToolAdapter({
    name: "delete_unpublished_offer",
    description: "Delete an unpublished eBay offer.",
    inputSchema: deleteUnpublishedOfferInputSchema,
    outputSchema: deleteUnpublishedOfferOutputSchema,
    destructive: true,
    summarizeConfirmation(args) {
      return {
        title: "Delete unpublished offer",
        summary: `Delete unpublished offer ${args.offerId}`,
        args,
      };
    },
    async execute(args, context) {
      return deleteUnpublishedOfferService.remove(args, context);
    },
  });
}

module.exports = {
  createDeleteUnpublishedOfferAdapter,
};
