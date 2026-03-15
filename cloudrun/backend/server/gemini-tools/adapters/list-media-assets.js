const { createToolAdapter } = require("../create-adapter");
const {
  listMediaAssetsInputSchema,
} = require("../../ebay/services/media-assets");
const {
  listMediaAssetsOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createListMediaAssetsAdapter({ mediaAssetsService }) {
  return createToolAdapter({
    name: "list_media_assets",
    description: "List uploaded seller-owned media assets.",
    inputSchema: listMediaAssetsInputSchema,
    outputSchema: listMediaAssetsOutputSchema,
    async execute(args, context) {
      return mediaAssetsService.list(args, context);
    },
  });
}

module.exports = {
  createListMediaAssetsAdapter,
};
