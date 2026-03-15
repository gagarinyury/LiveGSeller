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
  async function request({
    baseUrl,
    path,
    accessToken,
    searchParams,
    headers,
    method = "GET",
    body,
  }) {
    const response = await fetch(
      `${baseUrl}${path}${buildQueryString(searchParams)}`,
      {
        method,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          ...headers,
        },
        body,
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
        "X-EBAY-C-MARKETPLACE-ID": config.ebay.marketplaceId,
      },
    });
  }

  async function getDefaultCategoryTreeId(accessToken) {
    return request({
      baseUrl: config.ebay.apiBaseUrl,
      path: "/commerce/taxonomy/v1/get_default_category_tree_id",
      accessToken,
      searchParams: {
        marketplace_id: config.ebay.marketplaceId,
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

  return {
    getCurrentUser,
    getCategorySuggestions,
    getDefaultCategoryTreeId,
    getFulfillmentPolicies,
    getInventoryLocations,
    getItemAspectsForCategory,
    getPaymentPolicies,
    getReturnPolicies,
    getSellerPrivileges,
    searchBrowseListings,
  };
}

module.exports = {
  createEbayClient,
};
