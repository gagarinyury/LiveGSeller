const { z } = require("zod");

const DEFAULT_SCOPES = [
  "https://api.ebay.com/oauth/api_scope",
  "https://api.ebay.com/oauth/api_scope/sell.inventory",
  "https://api.ebay.com/oauth/api_scope/sell.account",
];

const envSchema = z.object({
  BACKEND_PORT: z.coerce.number().int().positive().default(8080),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:3000"),
  PUBLIC_BASE_URL: z.string().url(),
  EBAY_CALLBACK_PATH: z.string().default("/auth/ebay/callback"),
  EBAY_CLIENT_ID: z.string().min(1),
  EBAY_CLIENT_SECRET: z.string().min(1),
  EBAY_DEV_ID: z.string().min(1),
  EBAY_RU_NAME: z.string().min(1),
  EBAY_SANDBOX: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  EBAY_TOKEN_ENCRYPTION_KEY: z.string().min(1),
  EBAY_SCOPES: z.string().default(DEFAULT_SCOPES.join(" ")),
});

function getConfig(env = process.env) {
  const parsed = envSchema.parse(env);
  const callbackPath = parsed.EBAY_CALLBACK_PATH.startsWith("/")
    ? parsed.EBAY_CALLBACK_PATH
    : `/${parsed.EBAY_CALLBACK_PATH}`;

  return {
    port: parsed.BACKEND_PORT,
    frontendOrigin: parsed.FRONTEND_ORIGIN,
    publicBaseUrl: parsed.PUBLIC_BASE_URL.replace(/\/$/, ""),
    callbackPath,
    callbackUrl: `${parsed.PUBLIC_BASE_URL.replace(/\/$/, "")}${callbackPath}`,
    ebay: {
      clientId: parsed.EBAY_CLIENT_ID,
      clientSecret: parsed.EBAY_CLIENT_SECRET,
      devId: parsed.EBAY_DEV_ID,
      redirectUriName: parsed.EBAY_RU_NAME,
      environment: parsed.EBAY_SANDBOX ? "SANDBOX" : "PRODUCTION",
      tokenEncryptionKey: parsed.EBAY_TOKEN_ENCRYPTION_KEY,
      scopes: parsed.EBAY_SCOPES.split(/\s+/).filter(Boolean),
    },
  };
}

module.exports = {
  DEFAULT_SCOPES,
  getConfig,
};
