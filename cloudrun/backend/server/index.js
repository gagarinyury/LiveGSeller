require("dotenv-flow").config();

const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const EbayAuthToken = require("ebay-oauth-nodejs-client");
const { GoogleGenAI } = require("@google/genai");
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
  createInternalActionRegistry,
  createPublicLiveRegistry,
} = require("./gemini-tools/registry");
const {
  createGeminiToolRuntime,
} = require("./gemini-tools/runtime");
const { createLiveFlowService } = require("./gemini-tools/live-flow-service");
const { createAuthFlow } = require("./auth-flow");
const { createAuthAuditLogger } = require("./lib/auth-audit-log");
const { createToolAuditLogger } = require("./lib/tool-audit-log");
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
  renderHome,
  renderPrivacy,
  renderTerms,
} = require("./views");

const config = getConfig();
const app = express();
app.set("etag", false);
const frontendBuildDir = path.resolve(process.cwd(), "build");
const frontendIndexPath = path.join(frontendBuildDir, "index.html");
const hasFrontendBuild = fs.existsSync(frontendIndexPath);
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
const authAuditLogger = createAuthAuditLogger(config);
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
const internalActionRegistry = createInternalActionRegistry({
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
const liveFlowService = createLiveFlowService({
  listingDraftStore,
  agentContextBuilder,
  agentPlanner,
  agentStateMachine,
  endListingService,
  getListingDetailsService,
  getUserListingsService,
  internalActionRegistry,
  listingDraftLifecycleService,
  publishListingService,
  reviseListingService,
  updateListingDraftService,
  validateListingDraftService,
});
const geminiToolRegistry = createPublicLiveRegistry({
  liveFlowService,
});
const geminiToolRuntime = createGeminiToolRuntime({
  registry: geminiToolRegistry,
  sessionSecret: config.session.secret,
  toolAuditLogger,
});
const authFlow = createAuthFlow({
  config,
  sessionManager,
  tokenVault,
  ebayAuthToken,
  authAuditLogger,
});
const { requireConnectedSession } = authFlow;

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

app.use(authFlow.router);

app.post("/api/gemini/session", async (req, res) => {
  authFlow.setNoStore(res);
  const session = await authFlow.getSessionStatus(req, res, { refreshCookie: true });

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

if (hasFrontendBuild) {
  app.use(
    express.static(frontendBuildDir, {
      etag: false,
      index: false,
    })
  );

  app.get("/", (_req, res) => {
    res.sendFile(frontendIndexPath);
  });

  app.get(
    /^\/(?!api(?:\/|$)|auth(?:\/|$)|media(?:\/|$)|privacy$|terms$).*/,
    (_req, res) => {
      res.sendFile(frontendIndexPath);
    }
  );
} else {
  app.get("/", (_req, res) => {
    res.type("html").send(renderHome(config));
  });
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
        hasFrontendBuild,
      },
      null,
      2
    )
  );
});
