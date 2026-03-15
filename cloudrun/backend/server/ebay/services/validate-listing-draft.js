const { z } = require("zod");
const { emptyListingDraft, listingDraftSchema } = require("../../lib/listing-draft-schema");

const validateListingDraftInputSchema = z.object({
  draft: listingDraftSchema,
  requiredAspects: z.array(z.string().trim().min(1)).default([]),
});

function hasNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function createValidateListingDraftService() {
  async function validate(rawInput) {
    const input = validateListingDraftInputSchema.parse(rawInput);
    const draft = listingDraftSchema.parse({
      ...emptyListingDraft,
      ...input.draft,
    });

    const missingFields = [];
    const warnings = [];

    if (!hasNonEmptyString(draft.title)) {
      missingFields.push("title");
    } else if (draft.title.trim().length < 12) {
      warnings.push("Title is very short and may underperform on eBay.");
    }

    if (!draft.categoryId) {
      missingFields.push("categoryId");
    }
    if (!draft.condition) {
      missingFields.push("condition");
    }
    if (draft.price === null || draft.price <= 0) {
      missingFields.push("price");
    }
    if (!hasNonEmptyString(draft.description)) {
      missingFields.push("description");
    }
    if (!Array.isArray(draft.photos) || draft.photos.length === 0) {
      missingFields.push("photos");
    }

    const missingAspectNames = input.requiredAspects.filter((aspectName) => {
      const value = draft.itemSpecifics?.[aspectName];
      if (typeof value === "boolean") {
        return false;
      }
      if (typeof value === "number") {
        return false;
      }
      return !hasNonEmptyString(value);
    });

    if (draft.photos.length > 0 && draft.photos.length < 3) {
      warnings.push("Listing has fewer than 3 photos.");
    }

    const valid = missingFields.length === 0 && missingAspectNames.length === 0;
    const recommendedStatus = valid ? "ready" : "draft";

    return {
      valid,
      recommendedStatus,
      missingFields,
      missingAspectNames,
      warnings,
      draft: {
        ...draft,
        status: draft.status === "published" ? draft.status : recommendedStatus,
      },
    };
  }

  return {
    validate,
    validateListingDraftInputSchema,
  };
}

module.exports = {
  createValidateListingDraftService,
  validateListingDraftInputSchema,
};
