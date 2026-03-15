const https = require("node:https");
const { AppError } = require("../lib/app-error");

function parseJsonSafely(text) {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (_error) {
    return null;
  }
}

function buildQueryString(searchParams = {}) {
  const query = new URLSearchParams();

  Object.entries(searchParams).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    query.set(key, String(value));
  });

  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}

function createEbayClient(config) {
  async function requestWithHttps({
    baseUrl,
    path,
    accessToken,
    searchParams,
    headers,
    method = "GET",
    body,
  }) {
    const normalizedBody =
      body && typeof body === "object" && !(body instanceof Buffer)
        ? JSON.stringify(body)
        : body;
    const url = new URL(`${baseUrl}${path}${buildQueryString(searchParams)}`);
    const requestHeaders = {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(normalizedBody && typeof normalizedBody === "string"
        ? {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(normalizedBody),
          }
        : {}),
      ...headers,
    };

    const response = await new Promise((resolve, reject) => {
      const request = https.request(
        url,
        {
          method,
          headers: requestHeaders,
        },
        (result) => {
          let text = "";
          result.setEncoding("utf8");
          result.on("data", (chunk) => {
            text += chunk;
          });
          result.on("end", () => {
            resolve({
              ok:
                typeof result.statusCode === "number" &&
                result.statusCode >= 200 &&
                result.statusCode < 300,
              status: result.statusCode || 500,
              text,
              requestHeaders,
            });
          });
        }
      );

      request.on("error", reject);

      if (normalizedBody) {
        request.write(normalizedBody);
      }

      request.end();
    });

    const payload = parseJsonSafely(response.text);

    if (!response.ok) {
      throw new AppError({
        code: "EBAY_API_REQUEST_FAILED",
        status: response.status === 401 || response.status === 403 ? 502 : 500,
        message: `eBay request failed with status ${response.status}`,
        details: {
          status: response.status,
          path,
          requestHeaders: {
            ...response.requestHeaders,
            Authorization: "Bearer <redacted>",
          },
          response: payload || response.text || null,
        },
      });
    }

    return payload;
  }

  async function request({
    baseUrl,
    path,
    accessToken,
    searchParams,
    headers,
    method = "GET",
    body,
  }) {
    const normalizedBody =
      body && typeof body === "object" && !(body instanceof Buffer)
        ? JSON.stringify(body)
        : body;
    const requestHeaders = {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(normalizedBody && typeof normalizedBody === "string"
        ? {
            "Content-Type": "application/json",
          }
        : {}),
      ...headers,
    };

    const response = await fetch(
      `${baseUrl}${path}${buildQueryString(searchParams)}`,
      {
        method,
        headers: requestHeaders,
        body: normalizedBody,
      }
    );

    const text = await response.text();
    const payload = parseJsonSafely(text);

    if (!response.ok) {
      throw new AppError({
        code: "EBAY_API_REQUEST_FAILED",
        status: response.status === 401 || response.status === 403 ? 502 : 500,
        message: `eBay request failed with status ${response.status}`,
        details: {
          status: response.status,
          path,
          requestHeaders: {
            ...requestHeaders,
            Authorization: "Bearer <redacted>",
          },
          response: payload || text || null,
        },
      });
    }

    return payload;
  }

  async function getSellerPrivileges(accessToken) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/privilege",
      accessToken,
    });
  }

  async function searchBrowseListings(accessToken, input) {
    const filters = ["buyingOptions:{FIXED_PRICE}"];

    if (input.conditionFilter) {
      filters.push(`conditions:{${input.conditionFilter}}`);
    }

    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/buy/browse/v1/item_summary/search",
      accessToken,
      searchParams: {
        q: input.query,
        limit: input.limit,
        category_ids: input.categoryId || undefined,
        filter: filters.join(","),
      },
      headers: {
        "X-EBAY-C-MARKETPLACE-ID":
          input.marketplaceId || config.ebay.marketplaceId,
      },
    });
  }

  async function getDefaultCategoryTreeId(accessToken, marketplaceId) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/commerce/taxonomy/v1/get_default_category_tree_id",
      accessToken,
      searchParams: {
        marketplace_id: marketplaceId || config.ebay.marketplaceId,
      },
    });
  }

  async function getCategorySuggestions(accessToken, input) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(
        input.categoryTreeId
      )}/get_category_suggestions`,
      accessToken,
      searchParams: {
        q: input.query,
      },
    });
  }

  async function getItemAspectsForCategory(accessToken, input) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(
        input.categoryTreeId
      )}/get_item_aspects_for_category`,
      accessToken,
      searchParams: {
        category_id: input.categoryId,
      },
    });
  }

  async function getCurrentUser(accessToken) {
    return request({
      baseUrl: config.ebay.identityApiBaseUrl,
      path: "/commerce/identity/v1/user/",
      accessToken,
    });
  }

  async function getPaymentPolicies(accessToken, marketplaceId) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/payment_policy",
      accessToken,
      searchParams: {
        marketplace_id: marketplaceId,
      },
    });
  }

  async function getReturnPolicies(accessToken, marketplaceId) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/return_policy",
      accessToken,
      searchParams: {
        marketplace_id: marketplaceId,
      },
    });
  }

  async function getFulfillmentPolicies(accessToken, marketplaceId) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/fulfillment_policy",
      accessToken,
      searchParams: {
        marketplace_id: marketplaceId,
      },
    });
  }

  async function getInventoryLocations(accessToken) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/inventory/v1/location",
      accessToken,
      searchParams: {
        limit: 100,
      },
    });
  }

  async function getShippingServices(accessToken, marketplaceId, acceptLanguage) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/metadata/v1/shipping/marketplace/${encodeURIComponent(
        marketplaceId
      )}/get_shipping_services`,
      accessToken,
      headers: acceptLanguage
        ? {
            "Accept-Language": acceptLanguage,
          }
        : undefined,
    });
  }

  async function getOptedInPrograms(accessToken) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/program/get_opted_in_programs",
      accessToken,
    });
  }

  async function optInToProgram(accessToken, programType) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/program/opt_in",
      accessToken,
      method: "POST",
      body: {
        programType,
      },
    });
  }

  async function getInventoryLocation(accessToken, merchantLocationKey) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/location/${encodeURIComponent(
        merchantLocationKey
      )}`,
      accessToken,
    });
  }

  async function createInventoryLocation(
    accessToken,
    merchantLocationKey,
    payload
  ) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/location/${encodeURIComponent(
        merchantLocationKey
      )}`,
      accessToken,
      method: "POST",
      body: payload,
    });
  }

  async function createPaymentPolicy(accessToken, payload) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/payment_policy",
      accessToken,
      method: "POST",
      body: payload,
    });
  }

  async function createReturnPolicy(accessToken, payload) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/return_policy",
      accessToken,
      method: "POST",
      body: payload,
    });
  }

  async function createFulfillmentPolicy(accessToken, payload) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/account/v1/fulfillment_policy",
      accessToken,
      method: "POST",
      body: payload,
    });
  }

  async function createOrReplaceInventoryItem(
    accessToken,
    sku,
    payload,
    options = {}
  ) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/inventory_item/${encodeURIComponent(sku)}`,
      accessToken,
      method: "PUT",
      body: payload,
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function getInventoryItem(accessToken, sku, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/inventory_item/${encodeURIComponent(sku)}`,
      accessToken,
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function getInventoryItems(accessToken, input = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/inventory/v1/inventory_item",
      accessToken,
      searchParams: {
        limit: input.limit || 25,
        offset: input.offset || 0,
      },
      headers: input.contentLanguage
        ? {
            "Content-Language": input.contentLanguage,
          }
        : undefined,
    });
  }

  async function getOffers(accessToken, input) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/inventory/v1/offer",
      accessToken,
      searchParams: {
        marketplace_id: input.marketplaceId,
        sku: input.sku,
        limit: input.limit || 25,
        offset: input.offset || 0,
      },
      headers: input.contentLanguage
        ? {
            "Content-Language": input.contentLanguage,
          }
        : undefined,
    });
  }

  async function createOffer(accessToken, payload, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/sell/inventory/v1/offer",
      accessToken,
      method: "POST",
      body: payload,
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function getOffer(accessToken, offerId, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`,
      accessToken,
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function updateOffer(accessToken, offerId, payload, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`,
      accessToken,
      method: "PUT",
      body: payload,
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function deleteOffer(accessToken, offerId, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`,
      accessToken,
      method: "DELETE",
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function publishOffer(accessToken, offerId, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/publish`,
      accessToken,
      method: "POST",
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  async function withdrawOffer(accessToken, offerId, options = {}) {
    return requestWithHttps({
      baseUrl: config.ebay.apiBaseUrl,
      path: `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/withdraw`,
      accessToken,
      method: "POST",
      headers: options.contentLanguage
        ? {
            "Content-Language": options.contentLanguage,
          }
        : undefined,
    });
  }

  return {
    createFulfillmentPolicy,
    createInventoryLocation,
    createOffer,
    createOrReplaceInventoryItem,
    createPaymentPolicy,
    createReturnPolicy,
    deleteOffer,
    getCurrentUser,
    getCategorySuggestions,
    getDefaultCategoryTreeId,
    getFulfillmentPolicies,
    getInventoryLocation,
    getInventoryLocations,
    getInventoryItem,
    getInventoryItems,
    getItemAspectsForCategory,
    getOffer,
    getOffers,
    getOptedInPrograms,
    getPaymentPolicies,
    getReturnPolicies,
    getSellerPrivileges,
    getShippingServices,
    optInToProgram,
    publishOffer,
    searchBrowseListings,
    updateOffer,
    withdrawOffer,
  };
}

module.exports = {
  createEbayClient,
};
