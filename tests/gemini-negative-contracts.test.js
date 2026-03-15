const test = require("node:test");
const assert = require("node:assert/strict");

const { AppError, toErrorResponse } = require("../server/lib/app-error");
const { createMapListingDraftToEbayService } = require("../server/ebay/services/map-listing-draft-to-ebay");
const { createPublishListingService } = require("../server/ebay/services/publish-listing");
const { createReviseListingService } = require("../server/ebay/services/revise-listing");
const { createEndListingService } = require("../server/ebay/services/end-listing");
const { createDeleteUnpublishedOfferService } = require("../server/ebay/services/delete-unpublished-offer");
const { createValidateListingDraftService } = require("../server/ebay/services/validate-listing-draft");
const { createListingDraftStore } = require("../server/lib/listing-draft-store");
const { controlledErrorResponseSchema } = require("../server/lib/tool-contract-schemas");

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

const sessionId = "session-1";
const sellerKey = "ebay:test-seller";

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
    ],
    description: "Demo listing.",
    shipping: {},
    status: "draft",
    ...overrides,
  };
}

function expectAppError(error, expectedCode) {
  assert.equal(error instanceof AppError, true);
  const response = toErrorResponse(error);
  assert.doesNotThrow(() => controlledErrorResponseSchema.parse(response.body));
  assert.equal(response.body.code, expectedCode);
}

test("publish service returns confirmation-required before side effects", async () => {
  const service = createPublishListingService({
    onboardingService: {
      async requireDefaults() {
        throw new Error("should not run");
      },
    },
    listingDraftStore: createListingDraftStore(config),
    validateListingDraftService: createValidateListingDraftService(),
    resolveSellerSetupService: {
      async resolve() {
        throw new Error("should not run");
      },
    },
    mapListingDraftToEbayService: createMapListingDraftToEbayService(config),
    ebayAuthGateway: {
      async getSellerAccessToken() {
        throw new Error("should not run");
      },
    },
    ebayClient: {},
  });

  await assert.rejects(
    () => service.publish({ draft: createDraft(), confirmed: false }, { sessionId, sellerKey }),
    (error) => {
      expectAppError(error, "PUBLISH_CONFIRMATION_REQUIRED");
      return true;
    }
  );
});

test("publish service returns unmanaged-media error as a controlled response", async () => {
  const service = createPublishListingService({
    onboardingService: {
      async requireDefaults() {},
    },
    listingDraftStore: createListingDraftStore(config),
    validateListingDraftService: createValidateListingDraftService(),
    resolveSellerSetupService: {
      async resolve() {
        return {
          marketplaceId: "EBAY_FR",
          merchantLocationKey: "loc-1",
          paymentPolicyId: "pay-1",
          returnPolicyId: "ret-1",
          fulfillmentPolicyId: "ful-1",
          contentLanguage: "fr-FR",
        };
      },
    },
    mapListingDraftToEbayService: createMapListingDraftToEbayService(config),
    ebayAuthGateway: {
      async getSellerAccessToken() {
        return "seller-token";
      },
    },
    ebayClient: {},
  });

  await assert.rejects(
    () =>
      service.publish(
        {
          draft: createDraft({
            photos: ["https://images.example.net/not-managed.jpg"],
          }),
          confirmed: true,
        },
        { sessionId, sellerKey }
      ),
    (error) => {
      expectAppError(error, "UNMANAGED_MEDIA_URL");
      return true;
    }
  );
});

test("revise, end, and delete services expose stable confirmation/state errors", async () => {
  const inventoryItem = { sku: "sku-1" };
  const publishedOffer = { offerId: "offer-1", status: "PUBLISHED" };
  const unpublishedOffer = { offerId: "offer-2", status: "UNPUBLISHED" };

  const reviseService = createReviseListingService({
    listingDraftStore: createListingDraftStore(config),
    validateListingDraftService: createValidateListingDraftService(),
    resolveSellerSetupService: {
      async resolve() {
        throw new Error("should not run");
      },
    },
    listingResolutionService: {
      async resolve() {
        throw new Error("should not run");
      },
    },
    mapListingDraftToEbayService: createMapListingDraftToEbayService(config),
    ebayClient: {},
  });

  await assert.rejects(
    () => reviseService.revise({ offerId: "offer-1", patch: { price: 551 } }, { sessionId, sellerKey }),
    (error) => {
      expectAppError(error, "REVISE_CONFIRMATION_REQUIRED");
      return true;
    }
  );

  const endService = createEndListingService({
    listingResolutionService: {
      async resolve() {
        return {
          inventoryItem,
          offer: unpublishedOffer,
          accessToken: "seller-token",
          marketplace: { contentLanguage: "fr-FR" },
        };
      },
    },
    ebayClient: {
      async withdrawOffer() {
        throw new Error("should not run");
      },
      async getOffer() {
        throw new Error("should not run");
      },
    },
  });

  await assert.rejects(
    () => endService.end({ offerId: "offer-2", confirmed: true }, { sessionId, sellerKey }),
    (error) => {
      expectAppError(error, "OFFER_NOT_PUBLISHED");
      return true;
    }
  );

  const deleteService = createDeleteUnpublishedOfferService({
    listingDraftStore: createListingDraftStore(config),
    listingResolutionService: {
      async resolve() {
        return {
          inventoryItem,
          offer: publishedOffer,
          accessToken: "seller-token",
          marketplace: { contentLanguage: "fr-FR" },
        };
      },
    },
    ebayClient: {
      async deleteOffer() {
        throw new Error("should not run");
      },
    },
  });

  await assert.rejects(
    () => deleteService.remove({ offerId: "offer-1", confirmed: true }, { sellerKey }),
    (error) => {
      expectAppError(error, "OFFER_NOT_UNPUBLISHED");
      return true;
    }
  );
});
