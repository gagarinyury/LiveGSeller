const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const {
  emptyListingDraft,
  listingDraftPatchSchema,
  listingDraftSchema,
} = require("../../lib/listing-draft-schema");

const updateListingDraftInputSchema = z.object({
  draftId: z.string().trim().min(1).optional(),
  draft: listingDraftSchema.optional(),
  patch: listingDraftPatchSchema,
});

function listChangedFields(patch) {
  return Object.keys(patch).sort();
}

function mergeDraft(baseDraft, patch) {
  return listingDraftSchema.parse({
    ...baseDraft,
    ...patch,
    itemSpecifics: {
      ...(baseDraft.itemSpecifics || {}),
      ...(patch.itemSpecifics || {}),
    },
    shipping: {
      ...(baseDraft.shipping || {}),
      ...(patch.shipping || {}),
    },
    photos: patch.photos || baseDraft.photos,
  });
}

function createUpdateListingDraftService({ listingDraftStore } = {}) {
  async function update(rawInput, context = {}) {
    const input = updateListingDraftInputSchema.parse(rawInput);
    const patch = input.patch;

    if (input.draftId) {
      if (!listingDraftStore || !context.sellerKey) {
        throw new AppError({
          status: 500,
          code: "DRAFT_STORE_UNAVAILABLE",
          message:
            "update_listing_draft requires seller-bound draft storage when draftId is used.",
        });
      }

      const record = await listingDraftStore.update(
        input.draftId,
        context.sellerKey,
        (existing) => {
          const nextDraft = mergeDraft(existing.draft || emptyListingDraft, patch);
          return {
            draft: nextDraft,
            status:
              existing.status === "published"
                ? existing.status
                : nextDraft.status,
          };
        }
      );

      return {
        draftId: record.draftId,
        draft: record.draft,
        status: record.status,
        changedFields: listChangedFields(patch),
        mediaAssetIds: record.mediaAssetIds || [],
      };
    }

    const baseDraft = input.draft || emptyListingDraft;
    const nextDraft = mergeDraft(baseDraft, patch);

    return {
      draft: nextDraft,
      changedFields: listChangedFields(patch),
    };
  }

  return {
    update,
    updateListingDraftInputSchema,
  };
}

module.exports = {
  mergeDraft,
  createUpdateListingDraftService,
  updateListingDraftInputSchema,
};
