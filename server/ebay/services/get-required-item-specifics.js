const { z } = require("zod");

const getRequiredItemSpecificsInputSchema = z.object({
  categoryId: z.string().trim().min(1).max(32),
  categoryTreeId: z.string().trim().min(1).max(32).optional(),
});

function normalizeAspect(aspect) {
  const constraint = aspect?.aspectConstraint || {};
  return {
    name: aspect?.localizedAspectName
      ? String(aspect.localizedAspectName)
      : null,
    required: constraint.aspectRequired === true,
    usage: aspect?.aspectUsage ? String(aspect.aspectUsage) : null,
    mode: constraint.itemToAspectCardinality
      ? String(constraint.itemToAspectCardinality)
      : null,
    dataType: aspect?.aspectAdvancedDataType
      ? String(aspect.aspectAdvancedDataType)
      : null,
    format: constraint.aspectFormat ? String(constraint.aspectFormat) : null,
    maxValues:
      constraint.aspectMaxLength !== undefined
        ? Number(constraint.aspectMaxLength)
        : null,
    expectedRequiredByDate: constraint.expectedRequiredByDate || null,
    values: Array.isArray(aspect?.aspectValues)
      ? aspect.aspectValues
          .map((entry) =>
            entry?.localizedValue ? String(entry.localizedValue) : null
          )
          .filter(Boolean)
          .slice(0, 10)
      : [],
  };
}

function createRequiredItemSpecificsService({
  ebayAuthGateway,
  ebayClient,
}) {
  async function getForCategory(rawInput) {
    const input = getRequiredItemSpecificsInputSchema.parse(rawInput);
    const accessToken = await ebayAuthGateway.getApplicationAccessToken();
    let categoryTreeId = input.categoryTreeId || null;

    if (!categoryTreeId) {
      const tree = await ebayClient.getDefaultCategoryTreeId(accessToken);
      categoryTreeId = tree?.categoryTreeId ? String(tree.categoryTreeId) : null;
    }

    const response = await ebayClient.getItemAspectsForCategory(accessToken, {
      categoryId: input.categoryId,
      categoryTreeId,
    });

    const allAspects = (response?.aspects || []).map(normalizeAspect);

    return {
      categoryId: input.categoryId,
      categoryTreeId,
      requiredAspects: allAspects.filter((aspect) => aspect.required),
      recommendedAspects: allAspects.filter((aspect) => !aspect.required),
      warnings:
        allAspects.length === 0
          ? ["eBay returned no aspect metadata for this category."]
          : [],
    };
  }

  return {
    getForCategory,
    getRequiredItemSpecificsInputSchema,
  };
}

module.exports = {
  createRequiredItemSpecificsService,
  getRequiredItemSpecificsInputSchema,
};
