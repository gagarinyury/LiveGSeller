const { z } = require("zod");

const DEFAULT_SCOPES = [
  "https://api.ebay.com/oauth/api_scope",
  "https://api.ebay.com/oauth/api_scope/sell.inventory",
  "https://api.ebay.com/oauth/api_scope/sell.account",
  "https://api.ebay.com/oauth/api_scope/commerce.identity.readonly",
];
const DEFAULT_TOKEN_STORE_DRIVER = process.env.K_SERVICE
  ? "firestore"
  : "memory";
const DEFAULT_MEDIA_STORAGE_DRIVER = process.env.K_SERVICE ? "gcs" : "local";

const envSchema = z.object({
  BACKEND_PORT: z.coerce.number().int().positive().default(8080),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:3000"),
  PUBLIC_BASE_URL: z.string().url(),
  APP_SESSION_SECRET: z.string().min(1),
  APP_SESSION_COOKIE_NAME: z.string().default("ebay_live_session"),
  APP_SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(30),
  EBAY_CALLBACK_PATH: z.string().default("/auth/ebay/callback"),
  EBAY_CLIENT_ID: z.string().min(1),
  EBAY_CLIENT_SECRET: z.string().min(1),
  EBAY_DEV_ID: z.string().min(1),
  EBAY_RU_NAME: z.string().min(1),
  EBAY_SANDBOX: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  EBAY_MARKETPLACE_ID: z.string().default("EBAY_US"),
  EBAY_TOKEN_ENCRYPTION_KEY: z.string().min(1),
  EBAY_SCOPES: z.string().default(DEFAULT_SCOPES.join(" ")),
  TOKEN_STORE_DRIVER: z
    .enum(["memory", "firestore"])
    .default(DEFAULT_TOKEN_STORE_DRIVER),
  FIRESTORE_PROJECT_ID: z.string().min(1).optional(),
  FIRESTORE_DATABASE_ID: z.string().default("(default)"),
  FIRESTORE_TOKEN_COLLECTION: z.string().default("sellerSessions"),
  FIRESTORE_ONBOARDING_COLLECTION: z
    .string()
    .default("sellerOnboardingDefaults"),
  FIRESTORE_LISTING_DRAFT_COLLECTION: z
    .string()
    .default("listingDrafts"),
  FIRESTORE_MEDIA_ASSET_COLLECTION: z.string().default("mediaAssets"),
  FIRESTORE_TOOL_AUDIT_COLLECTION: z.string().default("toolAuditEvents"),
  FIRESTORE_AUTH_AUDIT_COLLECTION: z.string().default("authAuditEvents"),
  MEDIA_STORAGE_DRIVER: z
    .enum(["local", "gcs"])
    .default(DEFAULT_MEDIA_STORAGE_DRIVER),
  MEDIA_STORAGE_BUCKET: z.string().min(1).optional(),
  MEDIA_PUBLIC_BASE_URL: z.string().url().optional(),
  LOCAL_MEDIA_ROOT: z.string().default(".local/media"),
  MEDIA_MAX_FILE_SIZE_MB: z.coerce.number().int().positive().max(50).default(20),
  MEDIA_MAX_FILES: z.coerce.number().int().positive().max(20).default(10),
  GEMINI_API_KEY: z.string().min(1).optional(),
  REACT_APP_GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_EPHEMERAL_USES: z.coerce.number().int().positive().default(3),
  GEMINI_EPHEMERAL_TTL_MINUTES: z
    .coerce.number()
    .int()
    .positive()
    .max(60 * 20)
    .default(30),
  AGENT_PLANNER_MODEL: z.string().min(1).optional(),
  AUTH_DEBUG_LOGGING: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
});

function getConfig(env = process.env) {
  const parsed = envSchema.parse(env);
  const callbackPath = parsed.EBAY_CALLBACK_PATH.startsWith("/")
    ? parsed.EBAY_CALLBACK_PATH
    : `/${parsed.EBAY_CALLBACK_PATH}`;
  const geminiApiKey = parsed.GEMINI_API_KEY || parsed.REACT_APP_GEMINI_API_KEY;

  if (!geminiApiKey) {
    throw new Error(
      "Set GEMINI_API_KEY on the backend. REACT_APP_GEMINI_API_KEY is only supported as a temporary fallback."
    );
  }

  if (parsed.MEDIA_STORAGE_DRIVER === "gcs" && !parsed.MEDIA_STORAGE_BUCKET) {
    throw new Error("Set MEDIA_STORAGE_BUCKET when MEDIA_STORAGE_DRIVER=gcs.");
  }

  return {
    port: parsed.BACKEND_PORT,
    frontendOrigin: parsed.FRONTEND_ORIGIN,
    publicBaseUrl: parsed.PUBLIC_BASE_URL.replace(/\/$/, ""),
    callbackPath,
    callbackUrl: `${parsed.PUBLIC_BASE_URL.replace(/\/$/, "")}${callbackPath}`,
    session: {
      secret: parsed.APP_SESSION_SECRET,
      cookieName: parsed.APP_SESSION_COOKIE_NAME,
      maxAgeDays: parsed.APP_SESSION_MAX_AGE_DAYS,
    },
    ebay: {
      clientId: parsed.EBAY_CLIENT_ID,
      clientSecret: parsed.EBAY_CLIENT_SECRET,
      devId: parsed.EBAY_DEV_ID,
      redirectUriName: parsed.EBAY_RU_NAME,
      environment: parsed.EBAY_SANDBOX ? "SANDBOX" : "PRODUCTION",
      marketplaceId: parsed.EBAY_MARKETPLACE_ID,
      apiBaseUrl: parsed.EBAY_SANDBOX
        ? "https://api.sandbox.ebay.com"
        : "https://api.ebay.com",
      identityApiBaseUrl: parsed.EBAY_SANDBOX
        ? "https://apiz.sandbox.ebay.com"
        : "https://apiz.ebay.com",
      tokenEncryptionKey: parsed.EBAY_TOKEN_ENCRYPTION_KEY,
      scopes: parsed.EBAY_SCOPES.split(/\s+/).filter(Boolean),
    },
    storage: {
      driver: parsed.TOKEN_STORE_DRIVER,
      projectId: parsed.FIRESTORE_PROJECT_ID,
      databaseId: parsed.FIRESTORE_DATABASE_ID,
      tokenCollection: parsed.FIRESTORE_TOKEN_COLLECTION,
      onboardingCollection: parsed.FIRESTORE_ONBOARDING_COLLECTION,
      listingDraftCollection: parsed.FIRESTORE_LISTING_DRAFT_COLLECTION,
      mediaAssetCollection: parsed.FIRESTORE_MEDIA_ASSET_COLLECTION,
      toolAuditCollection: parsed.FIRESTORE_TOOL_AUDIT_COLLECTION,
      authAuditCollection: parsed.FIRESTORE_AUTH_AUDIT_COLLECTION,
    },
    media: {
      driver: parsed.MEDIA_STORAGE_DRIVER,
      bucketName: parsed.MEDIA_STORAGE_BUCKET || null,
      publicBaseUrl: (
        parsed.MEDIA_PUBLIC_BASE_URL || parsed.PUBLIC_BASE_URL
      ).replace(/\/$/, ""),
      localRoot: parsed.LOCAL_MEDIA_ROOT,
      maxFileSizeBytes: parsed.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024,
      maxFiles: parsed.MEDIA_MAX_FILES,
    },
    gemini: {
      apiKey: geminiApiKey,
      apiVersion: "v1alpha",
      ephemeralUses: parsed.GEMINI_EPHEMERAL_USES,
      ephemeralTtlMinutes: parsed.GEMINI_EPHEMERAL_TTL_MINUTES,
      plannerModel: parsed.AGENT_PLANNER_MODEL || null,
    },
    auth: {
      debugLogging: parsed.AUTH_DEBUG_LOGGING,
    },
  };
}

module.exports = {
  DEFAULT_SCOPES,
  getConfig,
};
