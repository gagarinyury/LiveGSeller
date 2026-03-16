const express = require("express");
const { z } = require("zod");
const { createSignedState, verifySignedState } = require("./lib/crypto");
const { AppError } = require("./lib/app-error");
const {
  renderAuthResult,
  renderAuthRedirect,
} = require("./views");

const AUTH_TRACE_QUERY_PARAM = "auth_trace";
const AUTH_CALLBACK_QUERY_PARAM = "auth_callback";

function setNoStore(res) {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

function buildDisconnectedStatus(hasSession = false) {
  return {
    connected: false,
    hasSession,
  };
}

function hasNamedCookie(req, cookieName) {
  return typeof req.headers.cookie === "string"
    ? req.headers.cookie.includes(`${cookieName}=`)
    : false;
}

function summarizeSessionId(sessionId) {
  return typeof sessionId === "string" && sessionId.length > 0
    ? sessionId.slice(0, 8)
    : null;
}

function summarizeUrlOrigin(url) {
  try {
    return new URL(String(url)).origin;
  } catch (_error) {
    return null;
  }
}

function parseRawState(rawState) {
  if (typeof rawState !== "string") {
    return null;
  }

  const [encoded] = rawState.split(".");
  if (!encoded) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch (_error) {
    return null;
  }
}

function buildSafeRequestPayload(req) {
  return {
    origin:
      typeof req.headers.origin === "string" ? req.headers.origin : null,
    referer:
      typeof req.headers.referer === "string" ? req.headers.referer : null,
    userAgent:
      typeof req.headers["user-agent"] === "string"
        ? req.headers["user-agent"]
        : null,
    secFetchSite:
      typeof req.headers["sec-fetch-site"] === "string"
        ? req.headers["sec-fetch-site"]
        : null,
  };
}

function createAuthFlow({
  config,
  sessionManager,
  tokenVault,
  ebayAuthToken,
  authAuditLogger,
}) {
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
      status: options.refreshCookie
        ? await tokenVault.getStatus(sessionId)
        : status,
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

  async function recordAuthEvent({
    authTraceId,
    eventType,
    status,
    req,
    sessionId = null,
    hasSessionRecord = null,
    connected = null,
    returnTo = null,
    payload = null,
    error = null,
  }) {
    if (!authTraceId) {
      return null;
    }

    return authAuditLogger.record({
      authTraceId,
      eventType,
      status,
      payload: {
        sessionIdPrefix: summarizeSessionId(sessionId),
        hasIncomingCookie: hasNamedCookie(req, config.session.cookieName),
        hasSessionRecord,
        connected,
        returnToOrigin: summarizeUrlOrigin(returnTo),
        storageDriver: config.storage.driver,
        ...buildSafeRequestPayload(req),
        ...(payload || {}),
      },
      error,
    });
  }

  function appendAuthTraceMarker(returnTo, authTraceId) {
    const parsed = new URL(String(returnTo || config.frontendOrigin));
    parsed.searchParams.set(AUTH_CALLBACK_QUERY_PARAM, "1");
    parsed.searchParams.set(AUTH_TRACE_QUERY_PARAM, authTraceId);
    return parsed.toString();
  }

  const router = express.Router();

  router.get("/api/oauth/ebay/status", async (req, res) => {
    setNoStore(res);
    const authTraceId =
      typeof req.query[AUTH_TRACE_QUERY_PARAM] === "string"
        ? req.query[AUTH_TRACE_QUERY_PARAM]
        : null;
    const session = await getSessionStatus(req, res, { refreshCookie: true });

    await recordAuthEvent({
      authTraceId,
      eventType: "oauth_status",
      status: session.status.connected ? "succeeded" : "info",
      req,
      sessionId: session.sessionId,
      hasSessionRecord: session.status.hasSession,
      connected: session.status.connected,
      payload: {
        scopeCount: config.ebay.scopes.length,
      },
    });

    const response = {
      callbackUrl: config.callbackUrl,
      environment: config.ebay.environment,
      storageDriver: config.storage.driver,
      session: {
        hasCookie: Boolean(session.sessionId),
      },
      tokenStatus: session.status,
      scopeCount: config.ebay.scopes.length,
    };

    if (config.auth.debugLogging) {
      response.authDebug = {
        authTraceId,
        hasIncomingCookie: hasNamedCookie(req, config.session.cookieName),
        hasSessionRecord: session.status.hasSession,
        sessionIdPrefix: summarizeSessionId(session.sessionId),
        storageDriver: config.storage.driver,
      };
    }

    res.json(response);
  });

  router.post("/api/oauth/ebay/disconnect", async (req, res) => {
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

  router.get("/auth/ebay/start", async (req, res) => {
    const sessionId = await ensureSession(req, res);
    const authTraceId = authAuditLogger.createTraceId();
    const returnTo = sessionManager.sanitizeReturnTo(
      typeof req.query.returnTo === "string"
        ? req.query.returnTo
        : config.frontendOrigin
    );
    const state = createSignedState(config.session.secret, {
      iat: Date.now(),
      authTraceId,
      sessionId,
      returnTo,
    });

    await recordAuthEvent({
      authTraceId,
      eventType: "oauth_start",
      status: "started",
      req,
      sessionId,
      hasSessionRecord: true,
      connected: false,
      returnTo,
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

    const parsedState = parseRawState(req.query?.state);
    const rawAuthTraceId =
      typeof parsedState?.authTraceId === "string"
        ? parsedState.authTraceId
        : null;

    try {
      const query = querySchema.parse(req.query);

      if (query.error) {
        await recordAuthEvent({
          authTraceId: rawAuthTraceId,
          eventType: "oauth_callback",
          status: "failed",
          req,
          returnTo: parsedState?.returnTo || null,
          payload: {
            stateVerified: false,
          },
          error: {
            code: "EBAY_AUTHORIZATION_FAILED",
            message: query.error_description || query.error,
          },
        });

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
        await recordAuthEvent({
          authTraceId: rawAuthTraceId,
          eventType: "oauth_callback",
          status: "failed",
          req,
          returnTo: parsedState?.returnTo || null,
          payload: {
            stateVerified: false,
          },
          error: {
            code: "MISSING_OAUTH_CALLBACK_FIELDS",
            message:
              "The callback did not include both code and state. Check the eBay redirect URI configuration.",
          },
        });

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
      await tokenVault.save(
        state.sessionId,
        {
          ...tokenPayload,
          obtainedAt: new Date().toISOString(),
        },
        sessionManager.buildSessionTimestamps(false)
      );

      await recordAuthEvent({
        authTraceId: state.authTraceId,
        eventType: "oauth_callback",
        status: "succeeded",
        req,
        sessionId: state.sessionId,
        hasSessionRecord: true,
        connected: true,
        returnTo: state.returnTo,
        payload: {
          stateVerified: true,
          tokenExchangeOk: true,
          tokenSaved: true,
          callbackSessionIdPrefix: summarizeSessionId(getSessionId(req)),
        },
      });

      res
        .status(200)
        .type("html")
        .send(
          renderAuthRedirect({
            title: "eBay connected",
            message:
              "Authorization finished. Finalizing your session and returning to the app.",
            redirectTo: appendAuthTraceMarker(
              state.returnTo,
              state.authTraceId
            ),
          })
        );
    } catch (error) {
      await recordAuthEvent({
        authTraceId: rawAuthTraceId,
        eventType: "oauth_callback",
        status: "failed",
        req,
        sessionId:
          typeof parsedState?.sessionId === "string" ? parsedState.sessionId : null,
        hasSessionRecord: null,
        connected: false,
        returnTo: parsedState?.returnTo || null,
        payload: {
          stateVerified: false,
        },
        error,
      });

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

  router.get(config.callbackPath, handleEbayCallback);

  if (config.callbackPath !== "/oauth/ebay/callback") {
    router.get("/oauth/ebay/callback", handleEbayCallback);
  }

  return {
    AUTH_CALLBACK_QUERY_PARAM,
    AUTH_TRACE_QUERY_PARAM,
    buildDisconnectedStatus,
    ensureSession,
    getSessionId,
    getSessionStatus,
    requireConnectedSession,
    router,
    setNoStore,
    summarizeSessionId,
  };
}

module.exports = {
  AUTH_CALLBACK_QUERY_PARAM,
  AUTH_TRACE_QUERY_PARAM,
  buildDisconnectedStatus,
  createAuthFlow,
  setNoStore,
  summarizeSessionId,
};
