const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { AppError } = require("../server/lib/app-error");

const {
  createGeminiToolRegistry,
} = require("../server/gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("../server/gemini-tools/runtime");
const {
  createGeminiToolsRouter,
} = require("../server/routes/gemini-tools");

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
    },
    photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
    description: "Demo listing.",
    shipping: {},
    status: "draft",
    ...overrides,
  };
}

function createDraftRecord(overrides = {}) {
  return {
    draftId: "draft-1",
    status: "draft",
    draft: createDraft(),
    validation: null,
    mediaAssetIds: [],
    offerId: null,
    listingId: null,
    sku: null,
    publishedAt: null,
    updatedAt: "2026-03-16T00:00:00.000Z",
    createdAt: "2026-03-16T00:00:00.000Z",
    ...overrides,
  };
}

function createRegistryServices() {
  return {
    listingDraftLifecycleService: {
      async create() {
        return { draftId: "draft-1" };
      },
      async get() {
        return createDraftRecord();
      },
      async list() {
        return {
          items: [
            {
              draftId: "draft-1",
              status: "draft",
              title: createDraft().title,
              price: 699,
              quantity: 1,
              categoryId: "111422",
              photoCount: 1,
              offerId: null,
              listingId: null,
              sku: null,
              updatedAt: "2026-03-16T00:00:00.000Z",
              createdAt: "2026-03-16T00:00:00.000Z",
              publishedAt: null,
            },
          ],
          total: 1,
        };
      },
    },
    updateListingDraftService: {
      async update() {
        return {
          draftId: "draft-1",
          draft: createDraft({ price: 551 }),
          status: "draft",
          changedFields: ["price"],
          mediaAssetIds: [],
        };
      },
    },
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({ status: "ready" }),
        };
      },
    },
    suggestEbayCategoryService: {
      async suggest() {
        return {
          query: "MacBook Air",
          marketplaceId: "EBAY_FR",
          categoryTreeId: "1",
          bestSuggestion: {
            categoryId: "111422",
            categoryName: "Ordinateurs portables",
            categoryTreeNodeLevel: 3,
            ancestors: [],
          },
          suggestions: [
            {
              categoryId: "111422",
              categoryName: "Ordinateurs portables",
              categoryTreeNodeLevel: 3,
              ancestors: [],
            },
          ],
          warnings: [],
        };
      },
    },
    requiredItemSpecificsService: {
      async getForCategory() {
        return {
          marketplaceId: "EBAY_FR",
          categoryId: "111422",
          categoryTreeId: "1",
          requiredAspects: [],
          recommendedAspects: [],
          warnings: [],
        };
      },
    },
    estimateMarketPriceService: {
      async estimate() {
        return {
          query: "MacBook Air",
          marketplaceId: "EBAY_FR",
          currency: "EUR",
          suggestedPrice: 699,
          medianPrice: 699,
          lowPrice: 650,
          highPrice: 730,
          sampleSize: 3,
          source: "ebay_active_listings",
          comparables: [
            {
              title: "MacBook Air",
              price: 699,
              itemWebUrl: "https://example.com/item/1",
            },
          ],
          warnings: [],
        };
      },
    },
    mediaAssetsService: {
      async list() {
        return {
          items: [],
          total: 0,
        };
      },
      async attach() {
        return {
          draftId: "draft-1",
          mediaAssetIds: ["asset-1"],
          photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
          attachedAssets: [
            {
              assetId: "asset-1",
              draftId: "draft-1",
              assetName: "photo-1.jpg",
              url: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
              mimeType: "image/jpeg",
              contentLength: 100,
              originalFileName: "photo-1.jpg",
              updatedAt: "2026-03-16T00:00:00.000Z",
              createdAt: "2026-03-16T00:00:00.000Z",
            },
          ],
        };
      },
      async remove() {
        return {
          draftId: "draft-1",
          mediaAssetIds: [],
          photos: [],
          removedAssetIds: ["asset-1"],
        };
      },
    },
    publishListingService: {
      async publish() {
        return {
          draftId: "draft-1",
          sku: "EGL-1",
          offerId: "offer-1",
          offerStatus: "PUBLISHED",
          listingId: "listing-1",
          published: true,
          inventoryItemPayload: { sku: "EGL-1" },
          offerPayload: { offerId: "offer-1" },
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {
          marketplaceId: "EBAY_FR",
          items: [
            {
              offerId: "offer-1",
              listingId: "listing-1",
              sku: "EGL-1",
              title: createDraft().title,
              status: "UNPUBLISHED",
              price: "699.0",
              currency: "EUR",
              imageUrl: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
          hasPrev: false,
          hasNext: false,
        };
      },
    },
    getListingDetailsService: {
      async get() {
        return {
          offerId: "offer-1",
          listingId: "listing-1",
          sku: "EGL-1",
          marketplaceId: "EBAY_FR",
          title: createDraft().title,
          status: "PUBLISHED",
          price: "699.0",
          currency: "EUR",
          imageUrl: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
          draft: createDraft(),
          sellerSetup: {
            marketplaceId: "EBAY_FR",
            merchantLocationKey: "loc-1",
            paymentPolicyId: "pay-1",
            returnPolicyId: "ret-1",
            fulfillmentPolicyId: "ful-1",
          },
        };
      },
    },
    reviseListingService: {
      async revise() {
        return {
          revised: true,
          draftId: "draft-1",
          offerId: "offer-1",
          listingId: "listing-1",
          sku: "EGL-1",
          marketplaceId: "EBAY_FR",
          title: createDraft().title,
          status: "PUBLISHED",
          price: "699.0",
          currency: "EUR",
          imageUrl: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
          draft: createDraft(),
          sellerSetup: {
            marketplaceId: "EBAY_FR",
            merchantLocationKey: "loc-1",
            paymentPolicyId: "pay-1",
            returnPolicyId: "ret-1",
            fulfillmentPolicyId: "ful-1",
          },
        };
      },
    },
    endListingService: {
      async end() {
        return {
          withdrawn: true,
          offerId: "offer-1",
          listingId: "listing-1",
          sku: "EGL-1",
          status: "UNPUBLISHED",
        };
      },
    },
    deleteUnpublishedOfferService: {
      async remove() {
        return {
          deleted: true,
          offerId: "offer-1",
          sku: "EGL-1",
          archivedDraftId: "draft-1",
        };
      },
    },
  };
}

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await callback(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

function createApp({ connected = true } = {}) {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });
  const app = express();
  app.use(express.json());
  app.use(
    "/api/gemini/tools",
    createGeminiToolsRouter({
      geminiToolRuntime: runtime,
      sellerContextService: {
        async resolve() {
          return { sellerKey: "seller-1" };
        },
      },
      async requireConnectedSession() {
        if (!connected) {
          throw new AppError({
            status: 412,
            code: "EBAY_AUTH_REQUIRED",
            message: "Connect eBay before calling tool endpoints.",
          });
        }
        return {
          sessionId: "session-1",
        };
      },
    })
  );
  return app;
}

test("GET /api/gemini/tools returns live declarations and destructive tool list", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/gemini/tools`);
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.tools[0].functionDeclarations.length, 17);
    assert.deepEqual(payload.destructiveToolNames, [
      "publish_listing",
      "revise_listing",
      "end_listing",
      "delete_unpublished_offer",
    ]);
  });
});

test("Gemini tool routes enforce auth and confirmation boundaries", async () => {
  await withServer(createApp({ connected: false }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/gemini/tools`);
    const payload = await response.json();
    assert.equal(response.status, 412);
    assert.equal(payload.code, "EBAY_AUTH_REQUIRED");
  });

  await withServer(createApp(), async (baseUrl) => {
    const readResponse = await fetch(`${baseUrl}/api/gemini/tools/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        toolName: "get_user_listings",
        args: { limit: 5 },
      }),
    });
    const readPayload = await readResponse.json();
    assert.equal(readResponse.status, 200);
    assert.equal(readPayload.ok, true);
    assert.equal(typeof readPayload.traceId, "string");
    assert.equal(readPayload.result.total, 1);

    const blockedResponse = await fetch(`${baseUrl}/api/gemini/tools/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        toolName: "publish_listing",
        args: { draftId: "draft-1", confirmed: true },
      }),
    });
    const blockedPayload = await blockedResponse.json();
    assert.equal(blockedResponse.status, 409);
    assert.equal(blockedPayload.code, "CONFIRMATION_REQUIRED");
    assert.ok(blockedPayload.details.confirmationToken);

    const confirmedResponse = await fetch(`${baseUrl}/api/gemini/tools/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        toolName: "publish_listing",
        args: { draftId: "draft-1", confirmed: true },
        confirmationToken: blockedPayload.details.confirmationToken,
      }),
    });
    const confirmedPayload = await confirmedResponse.json();
    assert.equal(confirmedResponse.status, 200);
    assert.equal(confirmedPayload.ok, true);
    assert.equal(typeof confirmedPayload.traceId, "string");
    assert.equal(confirmedPayload.result.published, true);
    assert.equal(confirmedPayload.result.offerId, "offer-1");
  });
});
