const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createGeminiToolRegistry,
} = require("../server/gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("../server/gemini-tools/runtime");

function createRecordingAuditLogger() {
  const records = [];
  return {
    records,
    createTraceId() {
      return `trace-${records.length + 1}`;
    },
    normalizeError(error) {
      if (!error) {
        return null;
      }
      return {
        code: error.code || "INTERNAL_ERROR",
        message: error.message || String(error),
        details: error.details,
      };
    },
    async record(input) {
      const record = {
        ...input,
        error: this.normalizeError(input.error),
      };
      records.push(record);
      return record;
    },
    async listBySeller() {
      return records;
    },
  };
}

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
          items: [
            {
              assetId: "asset-1",
              draftId: null,
              assetName: "photo-1.jpg",
              url: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
              mimeType: "image/jpeg",
              contentLength: 100,
              originalFileName: "photo-1.jpg",
              updatedAt: "2026-03-16T00:00:00.000Z",
              createdAt: "2026-03-16T00:00:00.000Z",
            },
          ],
          total: 1,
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
          items: [],
          total: 0,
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

test("Gemini tool registry exposes the full Wave 1 declaration set", () => {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const declarations = registry.listDeclarations();

  assert.equal(declarations.length, 17);
  assert.ok(
    declarations.some((declaration) => declaration.name === "publish_listing")
  );
  assert.ok(
    declarations.every(
      (declaration) =>
        declaration.parametersJsonSchema &&
        declaration.parametersJsonSchema.type === "object"
    )
  );
});

test("Gemini runtime executes read-only tools with validated output", async () => {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  const result = await runtime.execute(
    {
      toolName: "get_listing_draft",
      args: { draftId: "draft-1" },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(typeof result.traceId, "string");
  assert.equal(result.result.draftId, "draft-1");
  assert.equal(result.result.draft.title, createDraft().title);
});

test("Gemini runtime blocks destructive tools without confirmation and succeeds with a valid token", async () => {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  await assert.rejects(
    () =>
      runtime.execute(
        {
          toolName: "publish_listing",
          args: { draftId: "draft-1", confirmed: true },
        },
        {
          sessionId: "session-1",
          sellerKey: "seller-1",
        }
      ),
    (error) => {
      assert.equal(error.code, "CONFIRMATION_REQUIRED");
      assert.ok(error.details.confirmationToken);
      return true;
    }
  );

  let confirmationToken = null;
  try {
    await runtime.execute(
      {
        toolName: "publish_listing",
        args: { draftId: "draft-1", confirmed: true },
      },
      {
        sessionId: "session-1",
        sellerKey: "seller-1",
      }
    );
  } catch (error) {
    confirmationToken = error.details.confirmationToken;
  }

  const confirmed = await runtime.execute(
    {
      toolName: "publish_listing",
      args: { draftId: "draft-1", confirmed: true },
      confirmationToken,
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(typeof confirmed.traceId, "string");
  assert.equal(confirmed.result.published, true);
  assert.equal(confirmed.result.offerId, "offer-1");
});

test("Gemini runtime logs confirmation token rejection events for invalid tokens", async () => {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  await assert.rejects(
    () =>
      runtime.execute(
        {
          toolName: "publish_listing",
          args: { draftId: "draft-1", confirmed: true },
          confirmationToken: "not-a-valid-token",
        },
        {
          sessionId: "session-1",
          sellerKey: "seller-1",
        }
      ),
    (error) => {
      assert.equal(error.code, "CONFIRMATION_TOKEN_INVALID");
      return true;
    }
  );

  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_confirmation_rejected" &&
        record.toolName === "publish_listing" &&
        record.error?.code === "CONFIRMATION_TOKEN_INVALID"
    )
  );
});

test("Gemini runtime rejects unexpected listing fields on create_listing_draft", async () => {
  const registry = createGeminiToolRegistry(createRegistryServices());
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  await assert.rejects(
    () =>
      runtime.execute(
        {
          toolName: "create_listing_draft",
          args: {
            title: "iPhone 13 Pro Max",
            condition_id: 3000,
          },
        },
        {
          sessionId: "session-1",
          sellerKey: "seller-1",
        }
      ),
    (error) => {
      assert.equal(error.name, "ZodError");
      return true;
    }
  );

  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_failed" &&
        record.toolName === "create_listing_draft" &&
        record.error?.code === "INVALID_GEMINI_TOOL_INPUT"
    )
  );
});

test("Gemini runtime suppresses duplicate tool execution for the same functionCallId", async () => {
  let attachCalls = 0;
  const services = createRegistryServices();
  services.mediaAssetsService = {
    ...services.mediaAssetsService,
    async attach() {
      attachCalls += 1;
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
  };

  const auditLogger = createRecordingAuditLogger();
  const registry = createGeminiToolRegistry(services);
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  const first = await runtime.execute(
    {
      toolName: "attach_media_to_draft",
      args: {
        draftId: "draft-1",
        assetIds: ["asset-1"],
      },
      functionCallId: "fc-attach-1",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  const second = await runtime.execute(
    {
      toolName: "attach_media_to_draft",
      args: {
        draftId: "draft-1",
        assetIds: ["asset-1"],
      },
      functionCallId: "fc-attach-1",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(attachCalls, 1);
  assert.deepEqual(second.result, first.result);
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_duplicate_ignored" &&
        record.toolName === "attach_media_to_draft"
    )
  );
});
