const { z } = require("zod");
const { AppError } = require("../../lib/app-error");

const listMediaAssetsInputSchema = z.object({
  draftId: z.string().trim().min(1).optional(),
});

const attachMediaToDraftInputSchema = z.object({
  draftId: z.string().trim().min(1),
  assetIds: z.array(z.string().trim().min(1)).min(1),
});

const removeMediaFromDraftInputSchema = z.object({
  draftId: z.string().trim().min(1),
  assetIds: z.array(z.string().trim().min(1)).min(1),
});

function normalizeAsset(record) {
  return {
    assetId: record.assetId,
    draftId: record.draftId || null,
    assetName: record.assetName,
    url: record.url,
    mimeType: record.mimeType,
    contentLength: record.contentLength || null,
    originalFileName: record.originalFileName || null,
    updatedAt: record.updatedAt,
    createdAt: record.createdAt,
  };
}

async function loadDraftOrThrow(listingDraftStore, draftId, sellerKey) {
  const record = await listingDraftStore.getById(draftId);
  if (!record || record.sellerKey !== sellerKey) {
    throw new AppError({
      status: 404,
      code: "LISTING_DRAFT_NOT_FOUND",
      message: "Listing draft not found.",
      details: {
        draftId,
      },
    });
  }
  return record;
}

async function loadAssets(mediaAssetStore, sellerKey, assetIds) {
  return Promise.all(
    assetIds.map(async (assetId) => {
      const record = await mediaAssetStore.getById(assetId);
      if (!record || record.sellerKey !== sellerKey || record.deletedAt) {
        throw new AppError({
          status: 404,
          code: "MEDIA_ASSET_NOT_FOUND",
          message: "One or more media assets were not found for this seller.",
          details: {
            assetId,
          },
        });
      }
      return record;
    })
  );
}

function createMediaAssetsService({ mediaAssetStore, listingDraftStore }) {
  async function list(rawInput, context = {}) {
    const input = listMediaAssetsInputSchema.parse(rawInput || {});
    const records = await mediaAssetStore.listBySeller(context.sellerKey);
    const items = input.draftId
      ? records.filter((record) => record.draftId === input.draftId)
      : records;
    return {
      items: items.map(normalizeAsset),
      total: items.length,
    };
  }

  async function attach(rawInput, context = {}) {
    const input = attachMediaToDraftInputSchema.parse(rawInput || {});
    const draftRecord = await loadDraftOrThrow(
      listingDraftStore,
      input.draftId,
      context.sellerKey
    );
    const assets = await loadAssets(mediaAssetStore, context.sellerKey, input.assetIds);
    const nextAssetIds = [...new Set([...(draftRecord.mediaAssetIds || []), ...input.assetIds])];
    const nextPhotos = [...new Set([...(draftRecord.draft.photos || []), ...assets.map((asset) => asset.url)])];

    await Promise.all(
      assets.map((asset) =>
        mediaAssetStore.update(asset.assetId, context.sellerKey, () => ({
          draftId: input.draftId,
        }))
      )
    );

    const updatedDraft = await listingDraftStore.update(
      input.draftId,
      context.sellerKey,
      (existing) => ({
        draft: {
          ...existing.draft,
          photos: nextPhotos,
        },
        mediaAssetIds: nextAssetIds,
      })
    );

    return {
      draftId: updatedDraft.draftId,
      mediaAssetIds: updatedDraft.mediaAssetIds,
      photos: updatedDraft.draft.photos,
      attachedAssets: assets.map(normalizeAsset),
    };
  }

  async function remove(rawInput, context = {}) {
    const input = removeMediaFromDraftInputSchema.parse(rawInput || {});
    const draftRecord = await loadDraftOrThrow(
      listingDraftStore,
      input.draftId,
      context.sellerKey
    );
    const assets = await loadAssets(mediaAssetStore, context.sellerKey, input.assetIds);
    const removedUrls = new Set(assets.map((asset) => asset.url));
    const nextAssetIds = (draftRecord.mediaAssetIds || []).filter(
      (assetId) => !input.assetIds.includes(assetId)
    );
    const nextPhotos = (draftRecord.draft.photos || []).filter(
      (url) => !removedUrls.has(url)
    );

    await Promise.all(
      assets.map((asset) =>
        mediaAssetStore.update(asset.assetId, context.sellerKey, () => ({
          draftId: null,
        }))
      )
    );

    const updatedDraft = await listingDraftStore.update(
      input.draftId,
      context.sellerKey,
      (existing) => ({
        draft: {
          ...existing.draft,
          photos: nextPhotos,
        },
        mediaAssetIds: nextAssetIds,
      })
    );

    return {
      draftId: updatedDraft.draftId,
      mediaAssetIds: updatedDraft.mediaAssetIds,
      photos: updatedDraft.draft.photos,
      removedAssetIds: input.assetIds,
    };
  }

  return {
    attach,
    list,
    remove,
  };
}

module.exports = {
  createMediaAssetsService,
  attachMediaToDraftInputSchema,
  listMediaAssetsInputSchema,
  removeMediaFromDraftInputSchema,
};
