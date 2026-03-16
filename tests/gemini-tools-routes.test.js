const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { AppError } = require("../server/lib/app-error");

const {
  createPublicLiveRegistry,
} = require("../server/gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("../server/gemini-tools/runtime");
const {
  createGeminiToolsRouter,
} = require("../server/routes/gemini-tools");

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
    reasonSummary: "Ready for review.",
    reviewReady: true,
    review: {
      title: "Apple iPhone 13 Pro Max 256GB Blue",
      photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
      price: 552,
      condition: "used_very_good",
      categoryId: "9355",
      itemSpecifics: {
        Brand: "Apple",
      },
      description: "Auto-generated description.",
      status: "ready",
    },
    recentInternalActions: [],
    ...overrides,
  };
}

function createRegistryServices() {
  return {
    liveFlowService: {
      async startOrContinueListing(args) {
        return createFlowResult({
          reviewReady: false,
          nextQuestion: `Need more facts about ${args.intentText}`,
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
  const registry = createPublicLiveRegistry(createRegistryServices());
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

test("GET /api/gemini/tools returns only the public live declarations", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/gemini/tools`);
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    const names = payload.tools[0].functionDeclarations.map((item) => item.name);
    assert.deepEqual(names, [
      "start_or_continue_listing",
      "submit_listing_facts",
      "request_publish_review",
      "apply_listing_edit",
      "confirm_publish_listing",
    ]);
    assert.deepEqual(payload.destructiveToolNames, ["confirm_publish_listing"]);
  });
});

test("Gemini tool routes enforce auth, validation, and confirmation boundaries", async () => {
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
        toolName: "request_publish_review",
        args: { draftId: "draft-1" },
      }),
    });
    const readPayload = await readResponse.json();
    assert.equal(readResponse.status, 200);
    assert.equal(readPayload.ok, true);
    assert.equal(readPayload.result.reviewReady, true);

    const invalidResponse = await fetch(`${baseUrl}/api/gemini/tools/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        toolName: "start_or_continue_listing",
        args: { title: "iPhone 13" },
      }),
    });
    const invalidPayload = await invalidResponse.json();
    assert.equal(invalidResponse.status, 400);
    assert.equal(invalidPayload.code, "INVALID_GEMINI_TOOL_INPUT");

    const blockedResponse = await fetch(`${baseUrl}/api/gemini/tools/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        toolName: "confirm_publish_listing",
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
        toolName: "confirm_publish_listing",
        args: { draftId: "draft-1", confirmed: true },
        confirmationToken: blockedPayload.details.confirmationToken,
      }),
    });
    const confirmedPayload = await confirmedResponse.json();
    assert.equal(confirmedResponse.status, 200);
    assert.equal(confirmedPayload.ok, true);
    assert.equal(confirmedPayload.result.published, true);
    assert.equal(confirmedPayload.result.offerId, "offer-1");
  });
});
