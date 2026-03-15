const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createMapListingDraftToEbayService,
} = require("../server/ebay/services/map-listing-draft-to-ebay");
const {
  createEstimateMarketPriceService,
} = require("../server/ebay/services/estimate-market-price");

function createDraft(overrides = {}) {
  return {
    itemType: "console",
    title: "Nintendo Switch OLED bundle console",
    condition: "used_good",
    price: 249.5,
    quantity: 2,
    categoryId: "139971",
    itemSpecifics: {
      Brand: "Nintendo",
      Model: "Switch OLED",
    },
    photos: [
      "https://cdn.example.com/media/listing-photos/photo-1.jpg",
      "https://cdn.example.com/media/listing-photos/photo-2.jpg",
    ],
    description: "Includes dock, charger and a tested pair of Joy-Cons.",
    shipping: {},
    status: "draft",
    ...overrides,
  };
}

function createSellerSetup() {
  return {
    marketplaceId: "EBAY_US",
    merchantLocationKey: "main-warehouse",
    paymentPolicyId: "payment-policy-1",
    returnPolicyId: "return-policy-1",
    fulfillmentPolicyId: "fulfillment-policy-1",
  };
}

test("mapListingDraftToEbay builds inventory and offer payloads from a valid draft", () => {
  const service = createMapListingDraftToEbayService({
    publicBaseUrl: "https://app.example.com",
    media: {
      publicBaseUrl: "https://cdn.example.com",
    },
    ebay: {
      marketplaceId: "EBAY_US",
    },
  });

  const result = service.map({
    draft: createDraft({
      itemSpecifics: {
        " Brand ": " Nintendo ",
        WarrantyMonths: 12,
        Refurbished: false,
        Empty: "   ",
        "": "ignored",
      },
    }),
    sellerSetup: createSellerSetup(),
  });

  assert.equal(result.marketplaceId, "EBAY_US");
  assert.match(result.sku, /^EGL-\d{14}-[A-F0-9]{8}$/);
  assert.equal(result.inventoryItemPayload.condition, "USED_GOOD");
  assert.deepEqual(result.inventoryItemPayload.product.aspects, {
    Brand: ["Nintendo"],
    WarrantyMonths: ["12"],
    Refurbished: ["false"],
  });
  assert.deepEqual(result.inventoryItemPayload.product.imageUrls, [
    "https://cdn.example.com/media/listing-photos/photo-1.jpg",
    "https://cdn.example.com/media/listing-photos/photo-2.jpg",
  ]);
  assert.deepEqual(result.offerPayload, {
    sku: result.sku,
    marketplaceId: "EBAY_US",
    format: "FIXED_PRICE",
    availableQuantity: 2,
    categoryId: "139971",
    merchantLocationKey: "main-warehouse",
    listingDescription: "Includes dock, charger and a tested pair of Joy-Cons.",
    pricingSummary: {
      price: {
        value: "249.50",
        currency: "USD",
      },
    },
    listingPolicies: {
      paymentPolicyId: "payment-policy-1",
      returnPolicyId: "return-policy-1",
      fulfillmentPolicyId: "fulfillment-policy-1",
    },
  });
});

test("mapListingDraftToEbay rejects photo URLs that are not owned by the backend", () => {
  const service = createMapListingDraftToEbayService({
    publicBaseUrl: "https://app.example.com",
    media: {
      publicBaseUrl: "https://cdn.example.com",
    },
    ebay: {
      marketplaceId: "EBAY_US",
    },
  });

  assert.throws(
    () =>
      service.map({
        draft: createDraft({
          photos: ["https://images.example.net/not-managed.jpg"],
        }),
        sellerSetup: createSellerSetup(),
      }),
    (error) => {
      assert.equal(error.code, "UNMANAGED_MEDIA_URL");
      assert.equal(error.status, 400);
      return true;
    }
  );
});

test("mapListingDraftToEbay rejects unsupported listing conditions before publish", () => {
  const service = createMapListingDraftToEbayService({
    publicBaseUrl: "https://app.example.com",
    media: {
      publicBaseUrl: "https://cdn.example.com",
    },
    ebay: {
      marketplaceId: "EBAY_US",
    },
  });

  assert.throws(
    () =>
      service.map({
        draft: createDraft({
          condition: "collector_grade",
        }),
        sellerSetup: createSellerSetup(),
      }),
    (error) => {
      assert.equal(error.code, "UNSUPPORTED_LISTING_CONDITION");
      assert.equal(error.status, 400);
      return true;
    }
  );
});

test("estimateMarketPrice computes price statistics and passes the normalized browse condition filter", async () => {
  const calls = [];
  const service = createEstimateMarketPriceService({
    ebayAuthGateway: {
      async getApplicationAccessToken() {
        return "app-token";
      },
    },
    ebayClient: {
      async searchBrowseListings(accessToken, params) {
        calls.push({ accessToken, params });
        return {
          itemSummaries: [
            {
              title: "Comp 1",
              price: { value: "100.00", currency: "USD" },
              itemWebUrl: "https://www.ebay.com/itm/1",
              condition: "Used",
            },
            {
              title: "Comp 2",
              price: { value: "200.00", currency: "USD" },
              itemWebUrl: "https://www.ebay.com/itm/2",
              condition: "Used",
            },
            {
              title: "Comp 3",
              price: { value: "300.00", currency: "USD" },
              itemWebUrl: "https://www.ebay.com/itm/3",
              condition: "Used",
            },
            {
              title: "Comp 4",
              price: { value: "400.00", currency: "USD" },
              itemWebUrl: "https://www.ebay.com/itm/4",
              condition: "Used",
            },
            {
              title: "Broken price",
              price: { value: "NaN", currency: "USD" },
            },
          ],
        };
      },
    },
  });

  const result = await service.estimate({
    query: "switch oled",
    condition: "Open Box",
    categoryId: "139971",
    limit: 4,
  });

  assert.deepEqual(calls, [
    {
      accessToken: "app-token",
      params: {
        query: "switch oled",
        categoryId: "139971",
        conditionFilter: "USED",
        limit: 4,
      },
    },
  ]);
  assert.equal(result.currency, "USD");
  assert.equal(result.suggestedPrice, 250);
  assert.equal(result.medianPrice, 250);
  assert.equal(result.lowPrice, 100);
  assert.equal(result.highPrice, 400);
  assert.equal(result.sampleSize, 4);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.comparables, [
    {
      title: "Comp 1",
      price: 100,
      itemWebUrl: "https://www.ebay.com/itm/1",
      condition: "Used",
    },
    {
      title: "Comp 2",
      price: 200,
      itemWebUrl: "https://www.ebay.com/itm/2",
      condition: "Used",
    },
    {
      title: "Comp 3",
      price: 300,
      itemWebUrl: "https://www.ebay.com/itm/3",
      condition: "Used",
    },
    {
      title: "Comp 4",
      price: 400,
      itemWebUrl: "https://www.ebay.com/itm/4",
      condition: "Used",
    },
  ]);
});

test("estimateMarketPrice returns explicit warnings when condition mapping fails and no comparables are found", async () => {
  const service = createEstimateMarketPriceService({
    ebayAuthGateway: {
      async getApplicationAccessToken() {
        return "app-token";
      },
    },
    ebayClient: {
      async searchBrowseListings() {
        return {
          itemSummaries: [],
        };
      },
    },
  });

  const result = await service.estimate({
    query: "rare prototype console",
    condition: "museum-grade",
  });

  assert.equal(result.currency, null);
  assert.equal(result.suggestedPrice, null);
  assert.equal(result.sampleSize, 0);
  assert.deepEqual(result.comparables, []);
  assert.deepEqual(result.warnings, [
    "Condition 'museum-grade' was not mapped to an eBay Browse filter and was ignored.",
    "No active fixed-price eBay listings matched this query.",
  ]);
});
