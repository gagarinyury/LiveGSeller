const { z } = require("zod");

const suggestEbayCategoryInputSchema = z.object({
  query: z.string().trim().min(2).max(120),
});

function normalizeAncestors(ancestors) {
  return Array.isArray(ancestors)
    ? ancestors.map((entry) => ({
        categoryId: entry?.categoryId ? String(entry.categoryId) : null,
        categoryName: entry?.categoryName ? String(entry.categoryName) : null,
      }))
    : [];
}

function createSuggestEbayCategoryService({ config, ebayAuthGateway, ebayClient }) {
  async function suggest(rawInput) {
    const input = suggestEbayCategoryInputSchema.parse(rawInput);
    const accessToken = await ebayAuthGateway.getApplicationAccessToken();
    const tree = await ebayClient.getDefaultCategoryTreeId(accessToken);
    const treeId = String(tree?.categoryTreeId || "");
    const response = await ebayClient.getCategorySuggestions(accessToken, {
      categoryTreeId: treeId,
      query: input.query,
    });

    const suggestions = (response?.categorySuggestions || []).map((entry) => ({
      categoryId: entry?.category?.categoryId
        ? String(entry.category.categoryId)
        : null,
      categoryName: entry?.category?.categoryName
        ? String(entry.category.categoryName)
        : null,
      categoryTreeNodeLevel:
        entry?.categoryTreeNodeLevel !== undefined
          ? Number(entry.categoryTreeNodeLevel)
          : null,
      ancestors: normalizeAncestors(entry?.categoryTreeNodeAncestors),
    }));

    return {
      query: input.query,
      marketplaceId: config.ebay.marketplaceId,
      categoryTreeId: treeId || null,
      bestSuggestion: suggestions[0] || null,
      suggestions,
      warnings:
        suggestions.length === 0
          ? ["No eBay category suggestions matched this query."]
          : [],
    };
  }

  return {
    suggest,
    suggestEbayCategoryInputSchema,
  };
}

module.exports = {
  createSuggestEbayCategoryService,
  suggestEbayCategoryInputSchema,
};
