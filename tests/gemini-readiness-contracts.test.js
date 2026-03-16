const test = require("node:test");
const assert = require("node:assert/strict");

const { createListingDraftStore } = require("../server/lib/listing-draft-store");
const { createMediaAssetStore } = require("../server/lib/media-asset-store");
const { createListingDraftLifecycleService } = require("../server/ebay/services/listing-draft-lifecycle");
const { createMediaAssetsService } = require("../server/ebay/services/media-assets");
const { createGetUserListingsService } = require("../server/ebay/services/get-user-listings");
const { createGetListingDetailsService } = require("../server/ebay/services/get-listing-details");
const { createReviseListingService } = require("../server/ebay/services/revise-listing");
const { createEndListingService } = require("../server/ebay/services/end-listing");
const { createDeleteUnpublishedOfferService } = require("../server/ebay/services/delete-unpublished-offer");
const { createValidateListingDraftService } = require("../server/ebay/services/validate-listing-draft");
const { createMapListingDraftToEbayService } = require("../server/ebay/services/map-listing-draft-to-ebay");
const { createPublishListingService } = require("../server/ebay/services/publish-listing");
const {
  attachMediaToDraftOutputSchema,
  deleteListingDraftOutputSchema,
  deleteUnpublishedOfferOutputSchema,
  endListingOutputSchema,
  getListingDraftOutputSchema,
  getUserListingsOutputSchema,
  listListingDraftsOutputSchema,
  listMediaAssetsOutputSchema,
  listingDetailsOutputSchema,
  publishListingOutputSchema,
  removeMediaFromDraftOutputSchema,
  reviseListingOutputSchema,
  updateListingDraftOutputSchema,
  validateListingDraftOutputSchema,
} = require("../server/lib/tool-contract-schemas");

const config = {
  publicBaseUrl: "https://app.example.com",
  media: {
    publicBaseUrl: "https://cdn.example.com",
  },
  ebay: {
    marketplaceId: "EBAY_FR",
    environment: "PRODUCTION",
  },
  storage: {
    driver: "memory",
  },
};

const sellerKey = "ebay:test-seller";
const sessionId = "session-1";

function createDraft(overrides = {}) {
  return {
    itemType: "laptop",
    title: "Apple MacBook Air M4 13 pouces 16 Go 256 Go Argent",
    condition: "used_excellent",
    price: 699,
    quantity: 1,
    categoryId: "111422",
    itemSpecifics: {
      Marque: "Apple",
      "Taille d'écran": "13 in",
      Processeur: "Apple M4",
      "Taille de la RAM": "16 Go",
      "Capacité du SSD": "256 Go",
    },
    photos: [
      "https://cdn.example.com/media/listing-photos/photo-1.jpg",
      "https://cdn.example.com/media/listing-photos/photo-2.jpg",
    ],
    description: "Demo listing.",
    shipping: {},
    status: "draft",
    ...overrides,
  };
}

function createSellerSetup() {
  return {
    marketplaceId: "EBAY_FR",
    merchantLocationKey: "my-home-06200",
    paymentPolicyId: "payment-policy-1",
    returnPolicyId: "return-policy-1",
    fulfillmentPolicyId: "fulfillment-policy-1",
    contentLanguage: "fr-FR",
  };
}

test("draft lifecycle outputs conform to Zod tool contracts", async () => {
  const listingDraftStore = createListingDraftStore(config);
  const service = createListingDraftLifecycleService({ listingDraftStore });

  const created = await service.create(
    { draft: createDraft({ status: "draft" }) },
    { sellerKey }
  );
  assert.doesNotThrow(() => getListingDraftOutputSchema.partial({ offerId: true, listingId: true, sku: true, publishedAt: true, updatedAt: true, createdAt: true }).parse({
    ...created,
    offerId: null,
    listingId: null,
    sku: null,
    publishedAt: null,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  }));

  const fetched = await service.get({ draftId: created.draftId }, { sellerKey });
  assert.doesNotThrow(() => getListingDraftOutputSchema.parse(fetched));

  const listed = await service.list({}, { sellerKey });
  assert.doesNotThrow(() => listListingDraftsOutputSchema.parse(listed));

  const archived = await service.archive({ draftId: created.draftId }, { sellerKey });
  assert.doesNotThrow(() => deleteListingDraftOutputSchema.parse(archived));
});

test("media attachment outputs conform to Zod tool contracts", async () => {
  const listingDraftStore = createListingDraftStore(config);
  const mediaAssetStore = createMediaAssetStore(config);
  const draftService = createListingDraftLifecycleService({ listingDraftStore });
  const mediaService = createMediaAssetsService({ mediaAssetStore, listingDraftStore });

  const createdDraft = await draftService.create({ draft: createDraft({ photos: [] }) }, { sellerKey });
  const assetOne = await mediaAssetStore.create(sellerKey, {
    assetName: "photo-1.jpg",
    url: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
    mimeType: "image/jpeg",
    contentLength: 12345,
    originalFileName: "photo-1.jpg",
  });
  const assetTwo = await mediaAssetStore.create(sellerKey, {
    assetName: "photo-2.jpg",
    url: "https://cdn.example.com/media/listing-photos/photo-2.jpg",
    mimeType: "image/jpeg",
    contentLength: 22345,
    originalFileName: "photo-2.jpg",
  });

  const listed = await mediaService.list({}, { sellerKey });
  assert.doesNotThrow(() => listMediaAssetsOutputSchema.parse(listed));

  const attached = await mediaService.attach(
    { draftId: createdDraft.draftId, assetIds: [assetOne.assetId, assetTwo.assetId] },
    { sellerKey }
  );
  assert.doesNotThrow(() => attachMediaToDraftOutputSchema.parse(attached));

  const removed = await mediaService.remove(
    { draftId: createdDraft.draftId, assetIds: [assetOne.assetId] },
    { sellerKey }
  );
  assert.doesNotThrow(() => removeMediaFromDraftOutputSchema.parse(removed));
});

test("listing discovery outputs conform to Zod tool contracts", async () => {
  const inventoryItem = {
    sku: "EGL-1",
    product: {
      title: "MacBook Air",
      description: "Demo listing.",
      imageUrls: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
      aspects: {
        Marque: ["Apple"],
      },
    },
    condition: "USED_EXCELLENT",
    availability: {
      shipToLocationAvailability: {
        quantity: 1,
      },
    },
  };
  const offer = {
    offerId: "offer-1",
    sku: "EGL-1",
    marketplaceId: "EBAY_FR",
    status: "PUBLISHED",
    categoryId: "111422",
    listingDescription: "Demo listing.",
    pricingSummary: {
      price: {
        value: "699.0",
        currency: "EUR",
      },
    },
    listing: {
      listingId: "listing-1",
    },
  };

  const getUserListingsService = createGetUserListingsService({
    config,
    onboardingService: {
      async getDefaults() {
        return { marketplaceId: "EBAY_FR" };
      },
    },
    sellerContextService: {
      async resolve() {
        return { registrationMarketplaceId: "EBAY_FR" };
      },
    },
    ebayAuthGateway: {
      async getSellerAccessToken() {
        return "seller-token";
      },
    },
    ebayClient: {
      async getInventoryItems() {
        return {
          inventoryItems: [inventoryItem],
          total: 1,
        };
      },
      async getOffers() {
        return {
          offers: [offer],
        };
      },
    },
  });

  const listings = await getUserListingsService.list({ limit: 10, offset: 0 }, { sessionId });
  assert.doesNotThrow(() => getUserListingsOutputSchema.parse(listings));

  const getListingDetailsService = createGetListingDetailsService({
    resolveSellerSetupService: {
      async resolve() {
        return createSellerSetup();
      },
    },
    listingResolutionService: {
      async resolve() {
        return { inventoryItem, offer };
      },
    },
  });

  const details = await getListingDetailsService.get({ offerId: "offer-1" }, { sessionId });
  assert.doesNotThrow(() => listingDetailsOutputSchema.parse(details));
});

test("side-effect lifecycle outputs conform to Zod tool contracts", async () => {
  const sellerSetup = createSellerSetup();
  const inventoryItem = {
    sku: "EGL-2",
    product: {
      title: "MacBook Air",
      description: "Demo listing.",
      imageUrls: [
        "https://cdn.example.com/media/listing-photos/photo-1.jpg",
        "https://cdn.example.com/media/listing-photos/photo-2.jpg",
      ],
      aspects: {
        Marque: ["Apple"],
        "Taille d'écran": ["13 in"],
        Processeur: ["Apple M4"],
      },
    },
    condition: "USED_EXCELLENT",
    availability: {
      shipToLocationAvailability: {
        quantity: 1,
      },
    },
  };
  let currentOffer = {
    offerId: "offer-2",
    sku: "EGL-2",
    marketplaceId: "EBAY_FR",
    status: "PUBLISHED",
    categoryId: "111422",
    listingDescription: "Demo listing.",
    pricingSummary: {
      price: {
        value: "699.0",
        currency: "EUR",
      },
    },
    listing: {
      listingId: "listing-2",
    },
  };

  const reviseListingDraftStore = createListingDraftStore(config);
  const reviseService = createReviseListingService({
    listingDraftStore: reviseListingDraftStore,
    validateListingDraftService: createValidateListingDraftService(),
    resolveSellerSetupService: {
      async resolve() {
        return sellerSetup;
      },
    },
    listingResolutionService: {
      async resolve() {
        return {
          inventoryItem,
          offer: currentOffer,
          accessToken: "seller-token",
        };
      },
    },
    mapListingDraftToEbayService: createMapListingDraftToEbayService(config),
    ebayClient: {
      async createOrReplaceInventoryItem() {},
      async updateOffer(_token, _offerId, payload) {
        currentOffer = {
          ...currentOffer,
          listingDescription: payload.listingDescription,
          pricingSummary: payload.pricingSummary,
        };
      },
      async getOffer() {
        return currentOffer;
      },
      async getInventoryItem() {
        return inventoryItem;
      },
    },
  });

  const linkedDraft = await reviseListingDraftStore.create(sellerKey, {
    draft: createDraft({
      status: "published",
      price: 699,
    }),
    offerId: "offer-2",
    listingId: "listing-2",
    status: "published",
    publishedAt: "2026-03-16T00:00:00.000Z",
  }).catch(() => null);

  const revised = await reviseService.revise(
    {
      offerId: "offer-2",
      draftId: linkedDraft?.draftId,
      confirmed: true,
      patch: { price: 551 },
    },
    { sessionId, sellerKey }
  );
  assert.doesNotThrow(() => reviseListingOutputSchema.parse(revised));
  const persisted = await reviseListingDraftStore.getById(linkedDraft.draftId);
  assert.equal(persisted.status, "published");
  assert.equal(persisted.draft.status, "published");
  assert.equal(persisted.listingId, "listing-2");

  const endService = createEndListingService({
    listingResolutionService: {
      async resolve() {
        return {
          inventoryItem,
          offer: currentOffer,
          accessToken: "seller-token",
          marketplace: { contentLanguage: "fr-FR" },
        };
      },
    },
    ebayClient: {
      async withdrawOffer() {
        currentOffer = {
          ...currentOffer,
          status: "UNPUBLISHED",
        };
      },
      async getOffer() {
        return currentOffer;
      },
    },
  });

  const ended = await endService.end({ offerId: "offer-2", confirmed: true }, { sessionId });
  assert.doesNotThrow(() => endListingOutputSchema.parse(ended));

  const listingDraftStore = createListingDraftStore(config);
  await listingDraftStore.create(sellerKey, {
    draft: createDraft(),
    offerId: "offer-3",
    status: "draft",
  });
  const deleteService = createDeleteUnpublishedOfferService({
    listingDraftStore,
    listingResolutionService: {
      async resolve() {
        return {
          inventoryItem: { sku: "EGL-3" },
          offer: { offerId: "offer-3", status: "UNPUBLISHED" },
          accessToken: "seller-token",
          marketplace: { contentLanguage: "fr-FR" },
        };
      },
    },
    ebayClient: {
      async deleteOffer() {},
    },
  });

  const deleted = await deleteService.remove(
    { offerId: "offer-3", confirmed: true },
    { sellerKey }
  );
  assert.doesNotThrow(() => deleteUnpublishedOfferOutputSchema.parse(deleted));
});

test("publish output conforms to Zod tool contract", async () => {
  const listingDraftStore = createListingDraftStore(config);
  const draftRecord = await listingDraftStore.create(sellerKey, {
    draft: createDraft(),
    status: "ready",
  });

  const publishService = createPublishListingService({
    onboardingService: {
      async requireDefaults() {
        return true;
      },
    },
    listingDraftStore,
    validateListingDraftService: createValidateListingDraftService(),
    resolveSellerSetupService: {
      async resolve() {
        return createSellerSetup();
      },
    },
    mapListingDraftToEbayService: createMapListingDraftToEbayService(config),
    ebayAuthGateway: {
      async getSellerAccessToken() {
        return "seller-token";
      },
    },
    ebayClient: {
      async createOrReplaceInventoryItem() {},
      async createOffer() {
        return { offerId: "offer-publish-1" };
      },
      async getOffer() {
        return {
          offerId: "offer-publish-1",
          status: "UNPUBLISHED",
        };
      },
      async getOffers() {
        return { offers: [] };
      },
      async deleteOffer() {},
      async publishOffer() {
        return { listingId: "listing-publish-1" };
      },
    },
  });

  const published = await publishService.publish(
    { draftId: draftRecord.draftId, confirmed: true },
    { sessionId, sellerKey }
  );
  assert.doesNotThrow(() => publishListingOutputSchema.parse(published));
});

test("existing service outputs remain Gemini-safe after update and validate", async () => {
  const listingDraftStore = createListingDraftStore(config);
  const draftRecord = await listingDraftStore.create(sellerKey, {
    draft: createDraft({ price: 699, status: "draft" }),
    status: "draft",
    mediaAssetIds: [],
  });

  const updateService = require("../server/ebay/services/update-listing-draft").createUpdateListingDraftService({
    listingDraftStore,
  });

  const updated = await updateService.update(
    { draftId: draftRecord.draftId, patch: { price: 555 } },
    { sellerKey }
  );
  assert.doesNotThrow(() => updateListingDraftOutputSchema.parse(updated));

  const validateService = createValidateListingDraftService({ listingDraftStore });
  const validated = await validateService.validate(
    { draftId: draftRecord.draftId, requiredAspects: ["Marque"] },
    { sellerKey }
  );
  assert.doesNotThrow(() => validateListingDraftOutputSchema.parse(validated));
});
