require("dotenv-flow").config();

const express = require("express");
const EbayAuthToken = require("ebay-oauth-nodejs-client");
const { GoogleGenAI } = require("@google/genai");
const { z } = require("zod");
const { getConfig } = require("./config");
const { createSignedState, verifySignedState } = require("./lib/crypto");
const {
  emptyListingDraft,
  listingDraftSchema,
} = require("./lib/listing-draft-schema");
const { createTokenVault } = require("./lib/token-vault");
const {
  renderAuthResult,
  renderHome,
  renderPrivacy,
  renderTerms,
} = require("./views");

const config = getConfig();
const app = express();
const ebayAuthToken = new EbayAuthToken({
  clientId: config.ebay.clientId,
  clientSecret: config.ebay.clientSecret,
  redirectUri: config.ebay.redirectUriName,
});
const geminiServerClient = new GoogleGenAI({
  apiKey: config.gemini.apiKey,
  apiVersion: config.gemini.apiVersion,
});
const tokenVault = createTokenVault(config);
const DEFAULT_USER_KEY = "default";

app.use(express.json());

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", config.frontendOrigin);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  return next();
});

app.get("/", (_req, res) => {
  res.type("html").send(renderHome(config));
});

app.get("/privacy", (_req, res) => {
  res.type("html").send(renderPrivacy());
});

app.get("/terms", (_req, res) => {
  res.type("html").send(renderTerms());
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "ebay-auth-backend",
    environment: config.ebay.environment,
    callbackUrl: config.callbackUrl,
    storageDriver: config.storage.driver,
    geminiAuthMode: "ephemeral",
  });
});

app.get("/api/listing-draft/template", (_req, res) => {
  res.json({
    draft: listingDraftSchema.parse(emptyListingDraft),
  });
});

app.get("/api/oauth/ebay/status", async (_req, res) => {
  res.json({
    callbackUrl: config.callbackUrl,
    environment: config.ebay.environment,
    storageDriver: config.storage.driver,
    tokenStatus: await tokenVault.getStatus(DEFAULT_USER_KEY),
    scopeCount: config.ebay.scopes.length,
  });
});

app.post("/api/gemini/session", async (_req, res) => {
  const tokenStatus = await tokenVault.getStatus(DEFAULT_USER_KEY);

  if (!tokenStatus.connected) {
    res.status(412).json({
      ok: false,
      code: "EBAY_AUTH_REQUIRED",
      message: "Connect eBay before requesting a Gemini Live session.",
    });
    return;
  }

  const ttlMs = config.gemini.ephemeralTtlMinutes * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  try {
    const authToken = await geminiServerClient.authTokens.create({
      config: {
        uses: config.gemini.ephemeralUses,
        expireTime: expiresAt,
        newSessionExpireTime: expiresAt,
      },
    });

    if (!authToken.name) {
      throw new Error("Gemini auth token response did not include a token name");
    }

    res.status(201).json({
      ok: true,
      token: authToken.name,
      apiVersion: config.gemini.apiVersion,
      expireTime: expiresAt,
      newSessionExpireTime: expiresAt,
      uses: config.gemini.ephemeralUses,
    });
  } catch (error) {
    res.status(502).json({
      ok: false,
      code: "GEMINI_SESSION_ISSUE_FAILED",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.get("/auth/ebay/start", (req, res) => {
  const state = createSignedState(config.ebay.tokenEncryptionKey, {
    iat: Date.now(),
    returnTo:
      typeof req.query.returnTo === "string"
        ? req.query.returnTo
        : config.frontendOrigin,
  });

  const authUrl = ebayAuthToken.generateUserAuthorizationUrl(
    config.ebay.environment,
    config.ebay.scopes,
    { state, prompt: "login" }
  );

  res.redirect(authUrl);
});

async function handleEbayCallback(req, res) {
  const querySchema = z.object({
    code: z.string().optional(),
    state: z.string().optional(),
    error: z.string().optional(),
    error_description: z.string().optional(),
  });

  try {
    const query = querySchema.parse(req.query);

    if (query.error) {
      res
        .status(400)
        .type("html")
        .send(
          renderAuthResult({
            ok: false,
            title: "eBay authorization failed",
            message: query.error_description || query.error,
            details: JSON.stringify(query, null, 2),
          })
        );
      return;
    }

    if (!query.code || !query.state) {
      res
        .status(400)
        .type("html")
        .send(
          renderAuthResult({
            ok: false,
            title: "Missing OAuth callback fields",
            message:
              "The callback did not include both code and state. Check the eBay redirect URI configuration.",
            details: JSON.stringify(
              {
                callbackUrl: config.callbackUrl,
                redirectUriName: config.ebay.redirectUriName,
              },
              null,
              2
            ),
          })
        );
      return;
    }

    const state = verifySignedState(config.ebay.tokenEncryptionKey, query.state);
    const tokenResponse = await ebayAuthToken.exchangeCodeForAccessToken(
      config.ebay.environment,
      query.code
    );
    const tokenPayload =
      typeof tokenResponse === "string"
        ? JSON.parse(tokenResponse)
        : tokenResponse;

    await tokenVault.save(DEFAULT_USER_KEY, {
      ...tokenPayload,
      obtainedAt: new Date().toISOString(),
    });

    res
      .type("html")
      .send(
        renderAuthResult({
          ok: true,
          title: "eBay authorization connected",
          message:
            "Refresh and access tokens were received and stored in the server token vault.",
          details: JSON.stringify(
            {
              returnTo: state.returnTo,
              scope: tokenPayload.scope || null,
              hasRefreshToken: typeof tokenPayload.refresh_token === "string",
              expiresIn: tokenPayload.expires_in || null,
            },
            null,
            2
          ),
        })
      );
  } catch (error) {
    res
      .status(500)
      .type("html")
      .send(
        renderAuthResult({
          ok: false,
          title: "OAuth callback processing failed",
          message: error instanceof Error ? error.message : String(error),
          details: JSON.stringify(
            {
              callbackUrl: config.callbackUrl,
              redirectUriName: config.ebay.redirectUriName,
            },
            null,
            2
          ),
        })
      );
  }
}

app.get(config.callbackPath, handleEbayCallback);

if (config.callbackPath !== "/oauth/ebay/callback") {
  app.get("/oauth/ebay/callback", handleEbayCallback);
}

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify(
      {
        ok: true,
        service: "ebay-auth-backend",
        port: config.port,
        callbackUrl: config.callbackUrl,
        environment: config.ebay.environment,
        storageDriver: config.storage.driver,
      },
      null,
      2
    )
  );
});

module.exports = {
  app,
  server,
};
