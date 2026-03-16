const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { emptyListingDraft, listingDraftSchema } = require("../../lib/listing-draft-schema");

const createListingDraftInputSchema = z
  .object({
    draft: listingDraftSchema.optional(),
  })
  .strict();

const draftIdentifierSchema = z.object({
  draftId: z.string().trim().min(1),
});

const listListingDraftsInputSchema = z.object({
  includeArchived: z
    .union([z.boolean(), z.string().transform((value) => value === "true")])
    .optional()
    .default(false),
});

function summarizeDraft(record) {
  const draft = record.draft || emptyListingDraft;
  return {
    draftId: record.draftId,
    status: record.status,
    title: draft.title || "",
    price: draft.price,
    quantity: draft.quantity,
    categoryId: draft.categoryId,
    photoCount: Array.isArray(draft.photos) ? draft.photos.length : 0,
    offerId: record.offerId || null,
    listingId: record.listingId || null,
    sku: record.sku || null,
    updatedAt: record.updatedAt,
    createdAt: record.createdAt,
    publishedAt: record.publishedAt || null,
  };
}

function createListingDraftLifecycleService({ listingDraftStore }) {
  async function create(rawInput, context = {}) {
    const input = createListingDraftInputSchema.parse(rawInput || {});
    if (!context.sellerKey) {
      throw new AppError({
        status: 500,
        code: "SELLER_KEY_REQUIRED",
        message: "create_listing_draft requires seller context.",
      });
    }
    const record = await listingDraftStore.create(context.sellerKey, {
      draft: input.draft || { ...emptyListingDraft },
      status: input.draft?.status || "draft",
    });
    return {
      draftId: record.draftId,
      status: record.status,
      draft: record.draft,
      validation: record.validation,
      mediaAssetIds: record.mediaAssetIds,
    };
  }

  async function get(rawInput, context = {}) {
    const input = draftIdentifierSchema.parse(rawInput || {});
    const record = await listingDraftStore.getById(input.draftId);
    if (!record || record.sellerKey !== context.sellerKey) {
      throw new AppError({
        status: 404,
        code: "LISTING_DRAFT_NOT_FOUND",
        message: "Listing draft not found.",
      });
    }
    return {
      draftId: record.draftId,
      status: record.status,
      draft: record.draft,
      validation: record.validation || null,
      mediaAssetIds: record.mediaAssetIds || [],
      offerId: record.offerId || null,
      listingId: record.listingId || null,
      sku: record.sku || null,
      publishedAt: record.publishedAt || null,
      updatedAt: record.updatedAt,
      createdAt: record.createdAt,
    };
  }

  async function list(rawInput, context = {}) {
    const input = listListingDraftsInputSchema.parse(rawInput || {});
    const records = await listingDraftStore.listBySeller(context.sellerKey, {
      includeArchived: input.includeArchived,
    });
    return {
      items: records.map(summarizeDraft),
      total: records.length,
    };
  }

  async function archive(rawInput, context = {}) {
    const input = draftIdentifierSchema.parse(rawInput || {});
    const record = await listingDraftStore.update(
      input.draftId,
      context.sellerKey,
      (existing) => {
        if (existing.status === "published") {
          throw new AppError({
            status: 400,
            code: "PUBLISHED_DRAFT_CANNOT_BE_DELETED",
            message: "Published listing drafts cannot be deleted.",
            details: {
              draftId: input.draftId,
            },
          });
        }

        return {
          status: "archived",
        };
      }
    );

    return {
      draftId: record.draftId,
      archived: true,
      status: record.status,
    };
  }

  return {
    archive,
    create,
    draftIdentifierSchema,
    get,
    list,
  };
}

module.exports = {
  createListingDraftLifecycleService,
  createListingDraftInputSchema,
  draftIdentifierSchema,
  listListingDraftsInputSchema,
};
