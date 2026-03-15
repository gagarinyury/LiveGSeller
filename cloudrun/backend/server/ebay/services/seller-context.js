const { AppError } = require("../../lib/app-error");

function createSellerContextService({ ebayAuthGateway, ebayClient, tokenVault }) {
  async function resolve(sessionId) {
    const status = await tokenVault.getStatus(sessionId);

    if (status.sellerKey && status.sellerUserId) {
      return {
        sellerKey: status.sellerKey,
        sellerUserId: status.sellerUserId,
        sellerUsername: status.sellerUsername || null,
        registrationMarketplaceId: status.registrationMarketplaceId || null,
      };
    }

    try {
      const accessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);
      const user = await ebayClient.getCurrentUser(accessToken);
      const sellerUserId = String(user?.userId || "").trim();

      if (!sellerUserId) {
        throw new AppError({
          status: 502,
          code: "EBAY_USER_ID_MISSING",
          message: "eBay identity response did not include a stable userId.",
        });
      }

      const identity = {
        sellerKey: `ebay:${sellerUserId}`,
        sellerUserId,
        sellerUsername:
          typeof user?.username === "string" && user.username.trim().length > 0
            ? user.username.trim()
            : null,
        registrationMarketplaceId:
          typeof user?.registrationMarketplaceId === "string"
            ? user.registrationMarketplaceId
            : null,
      };

      await tokenVault.initializeSession(sessionId, {
        ...identity,
        updatedAt: new Date().toISOString(),
      });

      return identity;
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code === "EBAY_API_REQUEST_FAILED" &&
        (error.details?.status === 401 || error.details?.status === 403)
      ) {
        throw new AppError({
          status: 412,
          code: "EBAY_REAUTH_REQUIRED",
          message:
            "Reconnect eBay to grant identity permissions required for seller onboarding.",
        });
      }

      throw error;
    }
  }

  return {
    resolve,
  };
}

module.exports = {
  createSellerContextService,
};
