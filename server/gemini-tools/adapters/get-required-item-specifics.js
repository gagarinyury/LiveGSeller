const { createToolAdapter } = require("../create-adapter");
const {
  getRequiredItemSpecificsInputSchema,
} = require("../../ebay/services/get-required-item-specifics");
const {
  requiredItemSpecificsOutputSchema,
} = require("../../lib/tool-contract-schemas");

function createGetRequiredItemSpecificsAdapter({
  requiredItemSpecificsService,
}) {
  return createToolAdapter({
    name: "get_required_item_specifics",
    description: "Fetch required and recommended eBay item specifics for a category.",
    inputSchema: getRequiredItemSpecificsInputSchema,
    outputSchema: requiredItemSpecificsOutputSchema,
    async execute(args, context) {
      return requiredItemSpecificsService.getForCategory(args, context);
    },
  });
}

module.exports = {
  createGetRequiredItemSpecificsAdapter,
};
