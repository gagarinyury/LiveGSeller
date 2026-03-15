const { z } = require("zod");
const {
  emptyListingDraft,
  listingDraftPatchSchema,
  listingDraftSchema,
} = require("../../lib/listing-draft-schema");

const updateListingDraftInputSchema = z.object({
  draft: listingDraftSchema.optional(),
  patch: listingDraftPatchSchema,
});

function listChangedFields(patch) {
  return Object.keys(patch).sort();
}

function createUpdateListingDraftService() {
  async function update(rawInput) {
    const input = updateListingDraftInputSchema.parse(rawInput);
    const baseDraft = input.draft || emptyListingDraft;
    const patch = input.patch;

    const nextDraft = listingDraftSchema.parse({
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
  createUpdateListingDraftService,
  updateListingDraftInputSchema,
};
