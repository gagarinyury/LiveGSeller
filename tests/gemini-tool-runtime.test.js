const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createPublicLiveRegistry,
} = require("../server/gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("../server/gemini-tools/runtime");

function createFlowResult(overrides = {}) {
  return {
    draftId: "draft-1",
    draft: {
      itemType: "phone",
      title: "Apple iPhone 13 Pro Max 256GB Blue",
      condition: "used_very_good",
      price: 552,
      quantity: 1,
      categoryId: "9355",
      itemSpecifics: {
        Brand: "Apple",
        Model: "iPhone 13 Pro Max",
      },
      photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
      description: "Auto-generated description.",
      shipping: {},
      status: "ready",
    },
    validation: {
      valid: true,
      recommendedStatus: "ready",
      missingFields: [],
      missingAspectNames: [],
      warnings: [],
    },
    nextQuestion: null,
    reasonSummary: "Draft is ready for review.",
    reviewReady: true,
    review: {
      title: "Apple iPhone 13 Pro Max 256GB Blue",
      photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
      price: 552,
      condition: "used_very_good",
      categoryId: "9355",
      itemSpecifics: {
        Brand: "Apple",
        Model: "iPhone 13 Pro Max",
      },
      description: "Auto-generated description.",
      status: "ready",
    },
    recentInternalActions: [],
    ...overrides,
  };
}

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
    async listBySeller(_sellerKey, filters = {}) {
      return records.filter((record) => {
        if (
          filters.functionCallId &&
          record.functionCallId !== filters.functionCallId
        ) {
          return false;
        }
        if (filters.toolName && record.toolName !== filters.toolName) {
          return false;
        }
        return true;
      });
    },
  };
}

function createRegistryServices() {
  return {
    liveFlowService: {
      async startOrContinueListing(args) {
        return createFlowResult({
          nextQuestion: `Need one more detail about: ${args.intentText}`,
          reviewReady: false,
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
        });
      },
      async submitListingFacts() {
        return createFlowResult();
      },
      async requestPublishReview() {
        return createFlowResult();
      },
      async applyListingEdit(args) {
        return createFlowResult({
          draft: {
            ...createFlowResult().draft,
            description: `Edited: ${args.editText}`,
          },
          review: {
            ...createFlowResult().review,
            description: `Edited: ${args.editText}`,
          },
        });
      },
      async confirmPublishListing() {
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
  };
}

test("Gemini public registry exposes only the high-level live tools", () => {
  const registry = createPublicLiveRegistry(createRegistryServices());
  const names = registry.listDeclarations().map((item) => item.name);

  assert.deepEqual(names, [
    "start_or_continue_listing",
    "submit_listing_facts",
    "request_publish_review",
    "apply_listing_edit",
    "confirm_publish_listing",
  ]);
});

test("Gemini runtime executes high-level review tools with validated output", async () => {
  const registry = createPublicLiveRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  const result = await runtime.execute(
    {
      toolName: "request_publish_review",
      args: { draftId: "draft-1" },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(typeof result.traceId, "string");
  assert.equal(result.result.draftId, "draft-1");
  assert.equal(result.result.reviewReady, true);
  assert.equal(result.result.review.title, "Apple iPhone 13 Pro Max 256GB Blue");
});

test("Gemini runtime tolerates an empty start_or_continue_listing call", async () => {
  const registry = createPublicLiveRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  const result = await runtime.execute(
    {
      toolName: "start_or_continue_listing",
      args: {},
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(typeof result.traceId, "string");
  assert.equal(result.result.draftId, "draft-1");
  assert.equal(
    result.result.nextQuestion,
    "Need one more detail about: Start a new listing."
  );
});

test("Gemini runtime blocks confirm_publish_listing without confirmation and succeeds with a valid token", async () => {
  const registry = createPublicLiveRegistry(createRegistryServices());
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  await assert.rejects(
    () =>
      runtime.execute(
        {
          toolName: "confirm_publish_listing",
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
        toolName: "confirm_publish_listing",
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
      toolName: "confirm_publish_listing",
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

test("Gemini runtime accepts revise-shaped output from confirm_publish_listing after confirmation", async () => {
  const services = createRegistryServices();
  services.liveFlowService.confirmPublishListing = async () => ({
    revised: true,
    draftId: "draft-1",
    offerId: "offer-1",
    listingId: "listing-1",
    sku: "EGL-1",
    marketplaceId: "EBAY_FR",
    title: "Apple iPhone 13 Pro Max 256GB Blue",
    status: "PUBLISHED",
    price: "515.0",
    currency: "EUR",
    imageUrl: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
    draft: createFlowResult().draft,
    sellerSetup: null,
  });

  const registry = createPublicLiveRegistry(services);
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
  });

  let confirmationToken = null;
  try {
    await runtime.execute(
      {
        toolName: "confirm_publish_listing",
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
      toolName: "confirm_publish_listing",
      args: { draftId: "draft-1", confirmed: true },
      confirmationToken,
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(typeof confirmed.traceId, "string");
  assert.equal(confirmed.result.revised, true);
  assert.equal(confirmed.result.listingId, "listing-1");
});

test("Gemini runtime returns controlled invalid input errors for malformed public tools", async () => {
  const registry = createPublicLiveRegistry(createRegistryServices());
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
          toolName: "submit_listing_facts",
          args: {
            facts: { price: 500 },
          },
        },
        {
          sessionId: "session-1",
          sellerKey: "seller-1",
        }
      ),
    (error) => {
      assert.equal(error.code, "INVALID_GEMINI_TOOL_INPUT");
      assert.equal(error.status, 400);
      return true;
    }
  );

  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_failed" &&
        record.toolName === "submit_listing_facts" &&
        record.error?.code === "INVALID_GEMINI_TOOL_INPUT"
    )
  );
});

test("Gemini runtime normalizes fallback intentText aliases for start_or_continue_listing", async () => {
  let receivedIntent = null;
  const registry = createPublicLiveRegistry({
    liveFlowService: {
      ...createRegistryServices().liveFlowService,
      async startOrContinueListing(args) {
        receivedIntent = args.intentText;
        return createFlowResult({
          nextQuestion: `Need one more detail about: ${args.intentText}`,
          reviewReady: false,
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
        });
      },
    },
  });
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  const result = await runtime.execute(
    {
      toolName: "start_or_continue_listing",
      args: {
        text: "Sell my iPhone 15 Pro",
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(receivedIntent, "Sell my iPhone 15 Pro");
  assert.match(result.result.nextQuestion, /Sell my iPhone 15 Pro/);
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_input_validated" &&
        record.toolName === "start_or_continue_listing" &&
        record.payload?.normalizedArgs?.intentText === "Sell my iPhone 15 Pro"
    )
  );
});

test("Gemini runtime synthesizes a continuation intent when start_or_continue_listing only has draftId", async () => {
  let receivedArgs = null;
  const registry = createPublicLiveRegistry({
    liveFlowService: {
      ...createRegistryServices().liveFlowService,
      async startOrContinueListing(args) {
        receivedArgs = args;
        return createFlowResult({
          draftId: args.draftId,
          reviewReady: false,
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
        });
      },
    },
  });
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  await runtime.execute(
    {
      toolName: "start_or_continue_listing",
      args: {
        draftId: "draft-legacy",
        keepCurrentPhotos: true,
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.deepEqual(receivedArgs, {
    draftId: "draft-legacy",
    intentText: "Continue this draft.",
  });
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_input_validated" &&
        record.toolName === "start_or_continue_listing" &&
        record.payload?.normalizedArgs?.draftId === "draft-legacy" &&
        record.payload?.normalizedArgs?.intentText === "Continue this draft."
    )
  );
});

test("Gemini runtime normalizes facts aliases for submit_listing_facts", async () => {
  let receivedFacts = null;
  let receivedStructuredFacts = null;
  const registry = createPublicLiveRegistry({
    liveFlowService: {
      ...createRegistryServices().liveFlowService,
      async submitListingFacts(args) {
        receivedFacts = args.factsText;
        receivedStructuredFacts = args.facts;
        return createFlowResult();
      },
    },
  });
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  await runtime.execute(
    {
      toolName: "submit_listing_facts",
      args: {
        draftId: "draft-1",
        facts: ["iPhone 15 Pro", "256GB", "excellent condition"],
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(receivedFacts, "iPhone 15 Pro. 256GB. excellent condition");
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_input_validated" &&
        record.toolName === "submit_listing_facts" &&
        record.payload?.normalizedArgs?.factsText ===
          "iPhone 15 Pro. 256GB. excellent condition"
    )
  );

  await runtime.execute(
    {
      toolName: "submit_listing_facts",
      args: {
        draftId: "draft-1",
        facts: {
          categoryId: "9355",
          condition: "used_excellent",
          description: "Excellent condition",
          price: {
            value: 999,
            currency: "USD",
          },
          itemSpecifics: {
            Brand: "Apple",
            Storage: "256GB",
          },
        },
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(receivedStructuredFacts.categoryId, "9355");
  assert.match(receivedFacts, /category 9355/i);
  assert.match(receivedFacts, /condition used_excellent/i);
  assert.match(receivedFacts, /price 999 USD/i);
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_input_validated" &&
        record.toolName === "submit_listing_facts" &&
        record.payload?.normalizedArgs?.facts?.categoryId === "9355" &&
        /price 999 USD/i.test(record.payload?.normalizedArgs?.factsText || "")
    )
  );

  await runtime.execute(
    {
      toolName: "submit_listing_facts",
      args: {
        draftId: "draft-1",
        facts: {
          condition: "used excellent",
          price: "500 euros",
          itemSpecifics: {
            Brand: "Apple",
          },
        },
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(receivedStructuredFacts.price, undefined);
  assert.match(receivedFacts, /price 500 euros/i);
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_input_validated" &&
        record.toolName === "submit_listing_facts" &&
        record.payload?.normalizedArgs?.facts?.price === undefined &&
        /price 500 euros/i.test(record.payload?.normalizedArgs?.factsText || "")
    )
  );

  await runtime.execute(
    {
      toolName: "submit_listing_facts",
      args: {
        draftId: "draft-1",
        condition: "USED_EXCELLENT",
        price: "500 EUR",
        description: "Excellent condition",
        itemSpecifics: {
          Brand: "Apple",
          Color: "Silver",
        },
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(receivedStructuredFacts.condition, "USED_EXCELLENT");
  assert.equal(receivedStructuredFacts.description, "Excellent condition");
  assert.match(receivedFacts, /Brand Apple/i);
  assert.match(receivedFacts, /price 500 EUR/i);
});

test("Gemini runtime normalizes edit and review aliases for live high-level tools", async () => {
  let receivedEditArgs = null;
  let receivedReviewArgs = null;
  const registry = createPublicLiveRegistry({
    liveFlowService: {
      ...createRegistryServices().liveFlowService,
      async applyListingEdit(args) {
        receivedEditArgs = args;
        return createFlowResult({
          draftId: args.draftId,
        });
      },
      async requestPublishReview(args) {
        receivedReviewArgs = args;
        return createFlowResult({
          draftId: args.draftId,
        });
      },
    },
  });
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: createRecordingAuditLogger(),
  });

  await runtime.execute(
    {
      toolName: "apply_listing_edit",
      args: {
        draftId: "draft-1",
        editFacts: "Withdraw listing",
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.deepEqual(receivedEditArgs, {
    draftId: "draft-1",
    editText: "Withdraw listing",
  });

  await runtime.execute(
    {
      toolName: "apply_listing_edit",
      args: {
        draftId: "draft-1",
        price: "515 EUR",
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.deepEqual(receivedEditArgs, {
    draftId: "draft-1",
    editText: "price 515 EUR",
  });

  await runtime.execute(
    {
      toolName: "request_publish_review",
      args: {
        id: "draft-1",
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.deepEqual(receivedReviewArgs, {
    draftId: "draft-1",
  });
});

test("Gemini runtime suppresses duplicate execution for the same functionCallId", async () => {
  let submitCalls = 0;
  const registry = createPublicLiveRegistry({
    liveFlowService: {
      async startOrContinueListing() {
        return createFlowResult();
      },
      async submitListingFacts() {
        submitCalls += 1;
        return createFlowResult();
      },
      async requestPublishReview() {
        return createFlowResult();
      },
      async applyListingEdit() {
        return createFlowResult();
      },
      async confirmPublishListing() {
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
  });
  const auditLogger = createRecordingAuditLogger();
  const runtime = createGeminiToolRuntime({
    registry,
    sessionSecret: "secret-123",
    toolAuditLogger: auditLogger,
  });

  const context = {
    sessionId: "session-1",
    sellerKey: "seller-1",
  };
  const request = {
    toolName: "submit_listing_facts",
    args: {
      draftId: "draft-1",
      factsText: "Blue, 256 GB, battery health 87 percent.",
    },
    functionCallId: "fc-duplicate",
  };

  const first = await runtime.execute(request, context);
  const second = await runtime.execute(request, context);

  assert.equal(submitCalls, 1);
  assert.equal(second.result.draftId, first.result.draftId);
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "tool_duplicate_ignored" &&
        record.toolName === "submit_listing_facts"
    )
  );
});
