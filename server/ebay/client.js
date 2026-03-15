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
  async function request({ baseUrl, path, accessToken, searchParams, headers }) {
    const response = await fetch(
      `${baseUrl}${path}${buildQueryString(searchParams)}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          ...headers,
        },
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

  return {
    getSellerPrivileges,
    searchBrowseListings,
  };
}

module.exports = {
  createEbayClient,
};
