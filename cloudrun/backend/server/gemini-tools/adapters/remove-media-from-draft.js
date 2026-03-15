const { createToolAdapter } = require("../create-adapter");
const {
  removeMediaFromDraftInputSchema,
} = require("../../ebay/services/media-assets");
const {
  removeMediaFromDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createRemoveMediaFromDraftAdapter({ mediaAssetsService }) {
  return createToolAdapter({
    name: "remove_media_from_draft",
    description: "Detach media assets from a listing draft.",
    inputSchema: removeMediaFromDraftInputSchema,
    outputSchema: removeMediaFromDraftOutputSchema,
    async execute(args, context) {
      return mediaAssetsService.remove(args, context);
    },
  });
}

module.exports = {
  createRemoveMediaFromDraftAdapter,
};
