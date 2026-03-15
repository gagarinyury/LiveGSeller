function summarizeScopes(scope) {
  const values = typeof scope === "string" ? scope.split(/\s+/).filter(Boolean) : [];

  return {
    count: values.length,
    values,
  };
}

function normalizeSellingLimit(sellingLimit) {
  if (!sellingLimit || typeof sellingLimit !== "object") {
    return null;
  }

  return {
    amount:
      sellingLimit.amount?.value !== undefined
        ? Number(sellingLimit.amount.value)
        : null,
    currency: sellingLimit.amount?.currency || null,
    quantity:
      sellingLimit.quantity !== undefined ? Number(sellingLimit.quantity) : null,
  };
}

function createConnectivityService({ config, ebayAuthGateway, ebayClient, tokenVault }) {
  async function check(sessionId) {
    const status = await tokenVault.getStatus(sessionId);
    const sellerAccessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);
    const privileges = await ebayClient.getSellerPrivileges(sellerAccessToken);

    return {
      connected: true,
      environment: config.ebay.environment,
      hasRefreshToken: Boolean(status.hasRefreshToken),
      sellerScopeSummary: summarizeScopes(
        status.scope || config.ebay.scopes.join(" ")
      ),
      accountCheckOk: true,
      sellerRegistrationCompleted:
        privileges?.sellerRegistrationCompleted === true,
      sellingLimit: normalizeSellingLimit(privileges?.sellingLimit),
    };
  }

  return {
    check,
  };
}

module.exports = {
  createConnectivityService,
};
