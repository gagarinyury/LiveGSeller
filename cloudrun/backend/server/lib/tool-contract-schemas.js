const { z } = require("zod");
const {
  draftStatusSchema,
  listingDraftSchema,
} = require("./listing-draft-schema");

const nullableStringSchema = z.string().nullable();
const isoDateTimeSchema = z.string().datetime({ offset: true });

const validationResultSchema = z.object({
  valid: z.boolean(),
  recommendedStatus: z.enum(["draft", "ready"]),
  missingFields: z.array(z.string()),
  missingAspectNames: z.array(z.string()),
  warnings: z.array(z.string()),
  draft: listingDraftSchema,
});

const listingDraftSummarySchema = z.object({
  draftId: z.string().min(1),
  status: draftStatusSchema,
  title: z.string(),
  price: z.number().nullable(),
  quantity: z.number().int().positive(),
  categoryId: nullableStringSchema,
  photoCount: z.number().int().nonnegative(),
  offerId: nullableStringSchema,
  listingId: nullableStringSchema,
  sku: nullableStringSchema,
  updatedAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
  publishedAt: nullableStringSchema,
});

const listingDraftRecordSchema = z.object({
  draftId: z.string().min(1),
  status: draftStatusSchema,
  draft: listingDraftSchema,
  validation: validationResultSchema.nullable(),
  mediaAssetIds: z.array(z.string()),
});

const getListingDraftOutputSchema = listingDraftRecordSchema.extend({
  offerId: nullableStringSchema,
  listingId: nullableStringSchema,
  sku: nullableStringSchema,
  publishedAt: nullableStringSchema,
  updatedAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
});

const listListingDraftsOutputSchema = z.object({
  items: z.array(listingDraftSummarySchema),
  total: z.number().int().nonnegative(),
});

const deleteListingDraftOutputSchema = z.object({
  draftId: z.string().min(1),
  archived: z.literal(true),
  status: z.literal("archived"),
});

const mediaAssetSchema = z.object({
  assetId: z.string().min(1),
  draftId: nullableStringSchema,
  assetName: z.string().min(1),
  url: z.string().url(),
  mimeType: z.string().min(1),
  contentLength: z.number().int().positive().nullable(),
  originalFileName: nullableStringSchema,
  updatedAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
});

const listMediaAssetsOutputSchema = z.object({
  items: z.array(mediaAssetSchema),
  total: z.number().int().nonnegative(),
});

const attachMediaToDraftOutputSchema = z.object({
  draftId: z.string().min(1),
  mediaAssetIds: z.array(z.string()),
  photos: z.array(z.string().url()),
  attachedAssets: z.array(mediaAssetSchema),
});

const removeMediaFromDraftOutputSchema = z.object({
  draftId: z.string().min(1),
  mediaAssetIds: z.array(z.string()),
  photos: z.array(z.string().url()),
  removedAssetIds: z.array(z.string()),
});

const marketComparableSchema = z.object({
  title: z.string(),
  price: z.number(),
  itemWebUrl: z.string().url(),
  condition: z.string().optional(),
});

const estimateMarketPriceOutputSchema = z.object({
  query: z.string(),
  marketplaceId: z.string().min(1).optional(),
  currency: nullableStringSchema,
  suggestedPrice: z.number().nullable(),
  medianPrice: z.number().nullable(),
  lowPrice: z.number().nullable(),
  highPrice: z.number().nullable(),
  sampleSize: z.number().int().nonnegative(),
  source: z.literal("ebay_active_listings"),
  comparables: z.array(marketComparableSchema),
  warnings: z.array(z.string()),
});

const categoryAncestorSchema = z.object({
  categoryId: z.string(),
  categoryName: z.string(),
});

const categorySuggestionSchema = z.object({
  categoryId: z.string(),
  categoryName: z.string(),
  categoryTreeNodeLevel: z.number().int().nonnegative().nullable().optional(),
  ancestors: z.array(categoryAncestorSchema).optional(),
});

const suggestEbayCategoryOutputSchema = z.object({
  query: z.string(),
  marketplaceId: z.string().min(1),
  categoryTreeId: z.string().min(1),
  bestSuggestion: categorySuggestionSchema.nullable(),
  suggestions: z.array(categorySuggestionSchema),
  warnings: z.array(z.string()),
});

const itemAspectSchema = z.object({
  name: z.string(),
  required: z.boolean(),
  usage: z.string().nullable(),
  mode: z.string().nullable(),
  dataType: z.string().nullable(),
  format: z.string().nullable(),
  maxValues: z.number().nullable(),
  expectedRequiredByDate: z.string().nullable(),
  values: z.array(z.string()),
});

const requiredItemSpecificsOutputSchema = z.object({
  marketplaceId: z.string().min(1),
  categoryId: z.string().min(1),
  categoryTreeId: z.string().min(1),
  requiredAspects: z.array(itemAspectSchema),
  recommendedAspects: z.array(itemAspectSchema),
  warnings: z.array(z.string()),
});

const listingSummarySchema = z.object({
  offerId: z.string().min(1),
  listingId: nullableStringSchema,
  sku: nullableStringSchema,
  title: z.string(),
  status: nullableStringSchema,
  price: nullableStringSchema,
  currency: nullableStringSchema,
  imageUrl: z.string().url().nullable(),
});

const getUserListingsOutputSchema = z.object({
  marketplaceId: z.string().min(1),
  items: z.array(listingSummarySchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  hasPrev: z.boolean(),
  hasNext: z.boolean(),
});

const sellerSetupSummarySchema = z.object({
  marketplaceId: nullableStringSchema,
  merchantLocationKey: nullableStringSchema,
  paymentPolicyId: nullableStringSchema,
  returnPolicyId: nullableStringSchema,
  fulfillmentPolicyId: nullableStringSchema,
});

const listingDetailsOutputSchema = z.object({
  offerId: nullableStringSchema,
  listingId: nullableStringSchema,
  sku: nullableStringSchema,
  marketplaceId: nullableStringSchema,
  title: z.string(),
  status: nullableStringSchema,
  price: nullableStringSchema,
  currency: nullableStringSchema,
  imageUrl: z.string().url().nullable(),
  draft: listingDraftSchema,
  sellerSetup: sellerSetupSummarySchema.nullable(),
});

const reviseListingOutputSchema = listingDetailsOutputSchema.extend({
  revised: z.literal(true),
  draftId: nullableStringSchema,
});

const endListingOutputSchema = z.object({
  withdrawn: z.literal(true),
  offerId: z.string().min(1),
  listingId: nullableStringSchema,
  sku: nullableStringSchema,
  status: nullableStringSchema,
});

const deleteUnpublishedOfferOutputSchema = z.object({
  deleted: z.literal(true),
  offerId: z.string().min(1),
  sku: nullableStringSchema,
  archivedDraftId: nullableStringSchema,
});

const publishListingOutputSchema = z.object({
  draftId: nullableStringSchema.optional(),
  sku: z.string().min(1),
  offerId: z.string().min(1),
  offerStatus: z.string().min(1),
  listingId: nullableStringSchema,
  published: z.literal(true),
  inventoryItemPayload: z.record(z.string(), z.unknown()),
  offerPayload: z.record(z.string(), z.unknown()),
});

const updateListingDraftOutputSchema = z.object({
  draftId: z.string().min(1).optional(),
  draft: listingDraftSchema,
  status: draftStatusSchema,
  changedFields: z.array(z.string()),
  mediaAssetIds: z.array(z.string()).optional(),
});

const validateListingDraftOutputSchema = validationResultSchema.extend({
  draftId: z.string().min(1).optional(),
});

const controlledErrorResponseSchema = z.object({
  ok: z.literal(false),
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});

module.exports = {
  attachMediaToDraftOutputSchema,
  controlledErrorResponseSchema,
  deleteListingDraftOutputSchema,
  deleteUnpublishedOfferOutputSchema,
  endListingOutputSchema,
  estimateMarketPriceOutputSchema,
  getListingDraftOutputSchema,
  getUserListingsOutputSchema,
  listListingDraftsOutputSchema,
  listMediaAssetsOutputSchema,
  listingDetailsOutputSchema,
  mediaAssetSchema,
  publishListingOutputSchema,
  removeMediaFromDraftOutputSchema,
  requiredItemSpecificsOutputSchema,
  reviseListingOutputSchema,
  suggestEbayCategoryOutputSchema,
  updateListingDraftOutputSchema,
  validateListingDraftOutputSchema,
  validationResultSchema,
};
