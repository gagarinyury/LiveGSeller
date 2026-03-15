const { createToolAdapter } = require("../create-adapter");
const {
  attachMediaToDraftInputSchema,
} = require("../../ebay/services/media-assets");
const {
  attachMediaToDraftOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createAttachMediaToDraftAdapter({ mediaAssetsService }) {
  return createToolAdapter({
    name: "attach_media_to_draft",
    description: "Attach uploaded media assets to a listing draft.",
    inputSchema: attachMediaToDraftInputSchema,
    outputSchema: attachMediaToDraftOutputSchema,
    async execute(args, context) {
      return mediaAssetsService.attach(args, context);
    },
  });
}

module.exports = {
  createAttachMediaToDraftAdapter,
};
