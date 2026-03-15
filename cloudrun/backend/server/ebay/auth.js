const EbayAuthToken = require("ebay-oauth-nodejs-client");
const { AppError } = require("../lib/app-error");

const APP_SCOPE = "https://api.ebay.com/oauth/api_scope";

function parseTokenResponse(tokenResponse) {
  return typeof tokenResponse === "string"
    ? JSON.parse(tokenResponse)
    : tokenResponse;
}

function createEbayAuthGateway(config, tokenVault) {
  const ebayAuthToken = new EbayAuthToken({
    clientId: config.ebay.clientId,
    clientSecret: config.ebay.clientSecret,
    redirectUri: config.ebay.redirectUriName,
  });

  let cachedAppToken = null;

  async function getSellerTokenPayload(sessionId) {
    const payload = await tokenVault.get(sessionId);

    if (!payload?.refresh_token) {
      throw new AppError({
        status: 412,
        code: "EBAY_AUTH_REQUIRED",
        message: "Connect eBay before calling seller-scoped tools.",
      });
    }

    return payload;
  }

  async function getSellerAccessToken(sessionId) {
    const payload = await getSellerTokenPayload(sessionId);
    const refreshed = parseTokenResponse(
      await ebayAuthToken.getAccessToken(
        config.ebay.environment,
        payload.refresh_token,
        config.ebay.scopes
      )
    );
    const obtainedAt = new Date().toISOString();
    const mergedPayload = {
      ...payload,
      ...refreshed,
      refresh_token: refreshed.refresh_token || payload.refresh_token,
      obtainedAt,
    };

    await tokenVault.save(
      sessionId,
      mergedPayload,
      {
        environment: config.ebay.environment,
        updatedAt: obtainedAt,
      }
    );

    if (!mergedPayload.access_token) {
      throw new AppError({
        status: 502,
        code: "EBAY_USER_TOKEN_REFRESH_FAILED",
        message: "eBay did not return a refreshed user access token.",
      });
    }

    return mergedPayload.access_token;
  }

  async function getApplicationAccessToken() {
    const now = Date.now();
    if (cachedAppToken && cachedAppToken.expiresAt > now + 60_000) {
      return cachedAppToken.accessToken;
    }

    const token = parseTokenResponse(
      await ebayAuthToken.getApplicationToken(
        config.ebay.environment,
        APP_SCOPE
      )
    );

    if (!token?.access_token) {
      throw new AppError({
        status: 502,
        code: "EBAY_APP_TOKEN_FAILED",
        message: "eBay did not return an application access token.",
      });
    }

    cachedAppToken = {
      accessToken: token.access_token,
      expiresAt: now + Math.max((token.expires_in || 120) - 60, 60) * 1000,
    };

    return cachedAppToken.accessToken;
  }

  return {
    getApplicationAccessToken,
    getSellerAccessToken,
  };
}

module.exports = {
  createEbayAuthGateway,
};
