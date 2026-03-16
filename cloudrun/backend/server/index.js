require("dotenv-flow").config();

const express = require("express");
const EbayAuthToken = require("ebay-oauth-nodejs-client");
const { GoogleGenAI } = require("@google/genai");
const { z } = require("zod");
const { getConfig } = require("./config");
const { createEbayAuthGateway } = require("./ebay/auth");
const { createEbayClient } = require("./ebay/client");
const { createConnectivityService } = require("./ebay/services/connectivity");
const {
  createGetUserListingsService,
} = require("./ebay/services/get-user-listings");
const {
  createGetListingDetailsService,
} = require("./ebay/services/get-listing-details");
const {
  createEstimateMarketPriceService,
} = require("./ebay/services/estimate-market-price");
const {
  createSuggestEbayCategoryService,
} = require("./ebay/services/suggest-ebay-category");
const {
  createRequiredItemSpecificsService,
} = require("./ebay/services/get-required-item-specifics");
const {
  createUpdateListingDraftService,
} = require("./ebay/services/update-listing-draft");
const {
  createValidateListingDraftService,
} = require("./ebay/services/validate-listing-draft");
const {
  createPublishListingService,
} = require("./ebay/services/publish-listing");
const {
  createReviseListingService,
} = require("./ebay/services/revise-listing");
const {
  createEndListingService,
} = require("./ebay/services/end-listing");
const {
  createDeleteUnpublishedOfferService,
} = require("./ebay/services/delete-unpublished-offer");
const {
  createResolveSellerSetupService,
} = require("./ebay/services/resolve-seller-setup");
const {
  createListingResolutionService,
} = require("./ebay/services/listing-resolution");
const {
  createListingDraftLifecycleService,
} = require("./ebay/services/listing-draft-lifecycle");
const {
  createMediaAssetsService,
} = require("./ebay/services/media-assets");
const {
  createMapListingDraftToEbayService,
} = require("./ebay/services/map-listing-draft-to-ebay");
const {
  createSellerContextService,
} = require("./ebay/services/seller-context");
const {
  createGeminiToolRegistry,
} = require("./gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("./gemini-tools/runtime");
const { createToolAuditLogger } = require("./lib/tool-audit-log");
const { createSignedState, verifySignedState } = require("./lib/crypto");
const { AppError } = require("./lib/app-error");
const { createAgentStateMachine } = require("./agent/state-machine");
const { createAgentContextBuilder } = require("./agent/context-builder");
const { createAgentPlanner } = require("./agent/planner");
const {
  emptyListingDraft,
  listingDraftSchema,
} = require("./lib/listing-draft-schema");
const { createMediaStorage } = require("./lib/media-storage");
const { createMediaAssetStore } = require("./lib/media-asset-store");
const { createOnboardingStore } = require("./lib/onboarding-store");
const { createListingDraftStore } = require("./lib/listing-draft-store");
const { createMediaRouter } = require("./routes/media");
const { createGeminiToolsRouter } = require("./routes/gemini-tools");
const { createAgentRouter } = require("./routes/agent");
const { createOnboardingRouter } = require("./routes/onboarding");
const { createToolsRouter } = require("./routes/tools");
const { createSessionManager } = require("./lib/session");
const { createTokenVault } = require("./lib/token-vault");
const { createOnboardingService } = require("./onboarding/service");
const {
  renderAuthResult,
  renderAuthRedirect,
  renderHome,
  renderPrivacy,
  renderTerms,
} = require("./views");

const config = getConfig();
const app = express();
app.set("etag", false);
const sessionManager = createSessionManager(config);
const ebayAuthToken = new EbayAuthToken({
  clientId: config.ebay.clientId,
  clientSecret: config.ebay.clientSecret,
  redirectUri: config.ebay.redirectUriName,
});
const geminiServerClient = new GoogleGenAI({
  apiKey: config.gemini.apiKey,
  apiVersion: config.gemini.apiVersion,
});
const mediaStorage = createMediaStorage(config);
const mediaAssetStore = createMediaAssetStore(config);
const toolAuditLogger = createToolAuditLogger(config);
const tokenVault = createTokenVault(config);
const onboardingStore = createOnboardingStore(config);
const listingDraftStore = createListingDraftStore(config);
const ebayAuthGateway = createEbayAuthGateway(config, tokenVault);
const ebayClient = createEbayClient(config);
const sellerContextService = createSellerContextService({
  ebayAuthGateway,
  ebayClient,
  tokenVault,
});
const connectivityService = createConnectivityService({
  config,
  ebayAuthGateway,
  ebayClient,
  tokenVault,
});
const updateListingDraftService = createUpdateListingDraftService({
  listingDraftStore,
});
const validateListingDraftService = createValidateListingDraftService({
  listingDraftStore,
});
const onboardingService = createOnboardingService({
  config,
  onboardingStore,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const estimateMarketPriceService = createEstimateMarketPriceService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const suggestEbayCategoryService = createSuggestEbayCategoryService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const requiredItemSpecificsService = createRequiredItemSpecificsService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const resolveSellerSetupService = createResolveSellerSetupService({
  config,
  onboardingService,
  onboardingStore,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const getUserListingsService = createGetUserListingsService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const listingResolutionService = createListingResolutionService({
  config,
  onboardingService,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
});
const listingDraftLifecycleService = createListingDraftLifecycleService({
  listingDraftStore,
});
const mediaAssetsService = createMediaAssetsService({
  mediaAssetStore,
  listingDraftStore,
});
const getListingDetailsService = createGetListingDetailsService({
  resolveSellerSetupService,
  listingResolutionService,
});
const mapListingDraftToEbayService = createMapListingDraftToEbayService(config);
const publishListingService = createPublishListingService({
  onboardingService,
  listingDraftStore,
  validateListingDraftService,
  resolveSellerSetupService,
  mapListingDraftToEbayService,
  ebayAuthGateway,
  ebayClient,
});
const reviseListingService = createReviseListingService({
  listingDraftStore,
  validateListingDraftService,
  resolveSellerSetupService,
  listingResolutionService,
  mapListingDraftToEbayService,
  ebayClient,
});
const endListingService = createEndListingService({
  listingResolutionService,
  ebayClient,
});
const deleteUnpublishedOfferService = createDeleteUnpublishedOfferService({
  listingDraftStore,
  listingResolutionService,
  ebayClient,
});
const geminiToolRegistry = createGeminiToolRegistry({
  deleteUnpublishedOfferService,
  endListingService,
  estimateMarketPriceService,
  getListingDetailsService,
  getUserListingsService,
  listingDraftLifecycleService,
  mediaAssetsService,
  publishListingService,
  requiredItemSpecificsService,
  reviseListingService,
  suggestEbayCategoryService,
  updateListingDraftService,
  validateListingDraftService,
});
const geminiToolRuntime = createGeminiToolRuntime({
  registry: geminiToolRegistry,
  sessionSecret: config.session.secret,
  toolAuditLogger,
});
const agentStateMachine = createAgentStateMachine();
const agentContextBuilder = createAgentContextBuilder({
  listingDraftStore,
  mediaAssetStore,
  onboardingService,
  requiredItemSpecificsService,
  toolAuditLogger,
});
const agentPlanner = createAgentPlanner({
  config,
  aiClient: geminiServerClient,
  stateMachine: agentStateMachine,
  toolAuditLogger,
});

app.use(express.json());

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", config.frontendOrigin);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  return next();
});

function getSessionId(req) {
  return sessionManager.readSessionId(req);
}

async function ensureSession(req, res, preferredSessionId = null) {
  let sessionId = getSessionId(req);

  if (!sessionId) {
    sessionId = preferredSessionId || sessionManager.createSessionId();
  }

  const existingStatus = await tokenVault.getStatus(sessionId);
  const isNewSession = !existingStatus.hasSession;

  await tokenVault.initializeSession(
    sessionId,
    sessionManager.buildSessionTimestamps(isNewSession)
  );
  sessionManager.writeSessionCookie(res, sessionId);

  return sessionId;
}

function buildDisconnectedStatus(hasSession = false) {
  return {
    connected: false,
    hasSession,
  };
}

function setNoStore(res) {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

async function getSessionStatus(req, res, options = {}) {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    return {
      sessionId: null,
      status: buildDisconnectedStatus(false),
    };
  }

  const status = await tokenVault.getStatus(sessionId);

  if (options.refreshCookie) {
    await tokenVault.initializeSession(
      sessionId,
      sessionManager.buildSessionTimestamps(!status.hasSession)
    );
    sessionManager.writeSessionCookie(res, sessionId);
  }

  return {
    sessionId,
    status: options.refreshCookie ? await tokenVault.getStatus(sessionId) : status,
  };
}

async function requireConnectedSession(req, res) {
  const session = await getSessionStatus(req, res, { refreshCookie: true });

  if (!session.sessionId || !session.status.connected) {
    throw new AppError({
      status: 412,
      code: "EBAY_AUTH_REQUIRED",
      message: "Connect eBay before calling tool endpoints.",
    });
  }

  return session;
}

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
    mediaStorageDriver: config.media.driver,
    geminiAuthMode: "ephemeral",
    sessionCookieName: config.session.cookieName,
  });
});

app.get("/api/listing-draft/template", (_req, res) => {
  res.json({
    draft: listingDraftSchema.parse(emptyListingDraft),
  });
});

app.use(
  "/api/onboarding",
  createOnboardingRouter({
    onboardingService,
    resolveSellerSetupService,
    requireConnectedSession,
  })
);

app.use(
  "/api/media",
  createMediaRouter({
    config,
    mediaStorage,
    mediaAssetStore,
    sellerContextService,
    requireConnectedSession,
  })
);

app.use(
  "/media",
  createMediaRouter({
    config,
    mediaStorage,
    requireConnectedSession,
  })
);

app.use(
  "/api/tools",
  createToolsRouter({
    sellerContextService,
    connectivityService,
    listingDraftLifecycleService,
    mediaAssetsService,
    getUserListingsService,
    getListingDetailsService,
    reviseListingService,
    endListingService,
    deleteUnpublishedOfferService,
    estimateMarketPriceService,
    suggestEbayCategoryService,
    requiredItemSpecificsService,
    updateListingDraftService,
    validateListingDraftService,
    publishListingService,
    requireConnectedSession,
  })
);

app.use(
  "/api/gemini/tools",
  createGeminiToolsRouter({
    geminiToolRuntime,
    sellerContextService,
    requireConnectedSession,
  })
);

app.use(
  "/api/agent",
  createAgentRouter({
    agentContextBuilder,
    agentPlanner,
    agentStateMachine,
    sellerContextService,
    toolAuditLogger,
    requireConnectedSession,
  })
);

app.get("/api/oauth/ebay/status", async (req, res) => {
  setNoStore(res);
  const session = await getSessionStatus(req, res, { refreshCookie: true });
  res.json({
    callbackUrl: config.callbackUrl,
    environment: config.ebay.environment,
    storageDriver: config.storage.driver,
    session: {
      hasCookie: Boolean(session.sessionId),
    },
    tokenStatus: session.status,
    scopeCount: config.ebay.scopes.length,
  });
});

app.post("/api/oauth/ebay/disconnect", async (req, res) => {
  setNoStore(res);
  const sessionId = getSessionId(req);
  if (sessionId) {
    await tokenVault.disconnect(sessionId);
  }
  sessionManager.clearSessionCookie(res);
  res.json({
    ok: true,
    tokenStatus: buildDisconnectedStatus(false),
  });
});

app.post("/api/gemini/session", async (req, res) => {
  setNoStore(res);
  const session = await getSessionStatus(req, res, { refreshCookie: true });

  if (!session.sessionId || !session.status.connected) {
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

app.get("/auth/ebay/start", async (req, res) => {
  const sessionId = await ensureSession(req, res);
  const state = createSignedState(config.session.secret, {
    iat: Date.now(),
    sessionId,
    returnTo: sessionManager.sanitizeReturnTo(
      typeof req.query.returnTo === "string"
        ? req.query.returnTo
        : config.frontendOrigin
    ),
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

    const state = verifySignedState(config.session.secret, query.state);
    const tokenResponse = await ebayAuthToken.exchangeCodeForAccessToken(
      config.ebay.environment,
      query.code
    );
    const tokenPayload =
      typeof tokenResponse === "string"
        ? JSON.parse(tokenResponse)
        : tokenResponse;

    await ensureSession(req, res, state.sessionId);
    await tokenVault.save(state.sessionId, {
      ...tokenPayload,
      obtainedAt: new Date().toISOString(),
    }, sessionManager.buildSessionTimestamps(false));

    res
      .status(200)
      .type("html")
      .send(
        renderAuthRedirect({
          title: "eBay connected",
          message:
            "Authorization finished. Finalizing your session and returning to the app.",
          redirectTo: state.returnTo,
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

app.listen(config.port, () => {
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
