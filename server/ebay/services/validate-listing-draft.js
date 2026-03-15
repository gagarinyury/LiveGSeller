const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { emptyListingDraft, listingDraftSchema } = require("../../lib/listing-draft-schema");

const validateListingDraftInputSchema = z.object({
  draftId: z.string().trim().min(1).optional(),
  draft: listingDraftSchema.optional(),
  requiredAspects: z.array(z.string().trim().min(1)).default([]),
});

function hasNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function createValidateListingDraftService({ listingDraftStore } = {}) {
  async function validate(rawInput, context = {}) {
    const input = validateListingDraftInputSchema.parse(rawInput);
    let sourceDraft = input.draft;

    if (input.draftId) {
      if (!listingDraftStore || !context.sellerKey) {
        throw new AppError({
          status: 500,
          code: "DRAFT_STORE_UNAVAILABLE",
          message:
            "validate_listing_draft requires seller-bound draft storage when draftId is used.",
        });
      }
      const record = await listingDraftStore.getById(input.draftId);
      if (!record || record.sellerKey !== context.sellerKey) {
        throw new AppError({
          status: 404,
          code: "LISTING_DRAFT_NOT_FOUND",
          message: "Listing draft not found for validation.",
          details: {
            draftId: input.draftId,
          },
        });
      }
      sourceDraft = record.draft;
    }

    const draft = listingDraftSchema.parse({
      ...emptyListingDraft,
      ...sourceDraft,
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

    const result = {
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

    if (input.draftId && listingDraftStore && context.sellerKey) {
      await listingDraftStore.update(input.draftId, context.sellerKey, (existing) => ({
        draft: result.draft,
        validation: {
          valid,
          recommendedStatus,
          missingFields,
          missingAspectNames,
          warnings,
        },
        status:
          existing.status === "published"
            ? existing.status
            : result.draft.status,
      }));
      return {
        draftId: input.draftId,
        ...result,
      };
    }

    return result;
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
