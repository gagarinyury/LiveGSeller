const { createToolAdapter } = require("../create-adapter");
const {
  suggestEbayCategoryInputSchema,
} = require("../../ebay/services/suggest-ebay-category");
const {
  suggestEbayCategoryOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createSuggestEbayCategoryAdapter({ suggestEbayCategoryService }) {
  return createToolAdapter({
    name: "suggest_ebay_category",
    description: "Suggest the best eBay category for a product query.",
    inputSchema: suggestEbayCategoryInputSchema,
    outputSchema: suggestEbayCategoryOutputSchema,
    async execute(args, context) {
      return suggestEbayCategoryService.suggest(args, context);
    },
  });
}

module.exports = {
  createSuggestEbayCategoryAdapter,
};
