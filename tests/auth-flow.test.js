const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const {
  AUTH_TRACE_QUERY_PARAM,
  createAuthFlow,
} = require("../server/auth-flow");
const { verifySignedState } = require("../server/lib/crypto");
const { createSessionManager } = require("../server/lib/session");
const { createAuthAuditLogger } = require("../server/lib/auth-audit-log");

function createConfig(overrides = {}) {
  return {
    frontendOrigin: "https://app.example.com",
    publicBaseUrl: "https://api.example.com",
    callbackPath: "/auth/ebay/callback",
    callbackUrl: "https://api.example.com/auth/ebay/callback",
    ebay: {
      environment: "SANDBOX",
      scopes: ["scope-a", "scope-b"],
      redirectUriName: "example-runame",
      ...overrides.ebay,
    },
    session: {
      secret: "test-session-secret",
      cookieName: "ebay_live_session",
      maxAgeDays: 30,
      ...overrides.session,
    },
    storage: {
      driver: "memory",
      projectId: null,
      databaseId: "(default)",
      authAuditCollection: "authAuditEvents",
      ...overrides.storage,
    },
    auth: {
      debugLogging: true,
      ...overrides.auth,
    },
    ...overrides,
  };
}

class FakeTokenVault {
  constructor() {
    this.records = new Map();
  }

  async initializeSession(sessionId, sessionData) {
    const existing = this.records.get(sessionId) || {};
    this.records.set(sessionId, {
      ...existing,
      ...sessionData,
    });
  }

  async save(sessionId, tokenPayload, sessionData = {}) {
    const existing = this.records.get(sessionId) || {};
    this.records.set(sessionId, {
      ...existing,
      ...sessionData,
      encryptedPayload: JSON.stringify(tokenPayload),
      hasRefreshToken: typeof tokenPayload.refresh_token === "string",
      scope: tokenPayload.scope || null,
    });
  }

  async getStatus(sessionId) {
    const record = this.records.get(sessionId);
    if (!record) {
      return {
        connected: false,
        hasSession: false,
      };
    }

    return {
      connected: Boolean(record.encryptedPayload),
      hasSession: true,
      hasRefreshToken: Boolean(record.hasRefreshToken),
      scope: record.scope || null,
      updatedAt: record.updatedAt || null,
      createdAt: record.createdAt || null,
      lastSeenAt: record.lastSeenAt || null,
      expiresAt: record.expiresAt || null,
      environment: record.environment || null,
    };
  }

  async disconnect(sessionId) {
    this.records.delete(sessionId);
  }
}

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await callback(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

function createApp() {
  const config = createConfig();
  const sessionManager = createSessionManager(config);
  const tokenVault = new FakeTokenVault();
  const authAuditLogger = createAuthAuditLogger(config);
  const ebayAuthToken = {
    async exchangeCodeForAccessToken(_environment, code) {
      return {
        access_token: `access-for-${code}`,
        refresh_token: "refresh-token-1",
        expires_in: 7200,
        scope: "scope-a scope-b",
      };
    },
    generateUserAuthorizationUrl(_environment, _scopes, options) {
      const url = new URL("https://auth.example.com/authorize");
      url.searchParams.set("state", options.state);
      url.searchParams.set("prompt", options.prompt);
      return url.toString();
    },
  };

  const authFlow = createAuthFlow({
    config,
    sessionManager,
    tokenVault,
    ebayAuthToken,
    authAuditLogger,
  });

  const app = express();
  app.use(express.json());
  app.use(authFlow.router);

  return {
    app,
    authAuditLogger,
    config,
  };
}

test("oauth start -> callback -> status keeps auth trace and safe audit payloads", async () => {
  const { app, authAuditLogger, config } = createApp();

  await withServer(app, async (baseUrl) => {
    const startResponse = await fetch(
      `${baseUrl}/auth/ebay/start?returnTo=${encodeURIComponent(
        "https://app.example.com/app?step=1"
      )}`,
      {
        redirect: "manual",
        headers: {
          origin: "https://app.example.com",
          referer: "https://app.example.com/",
          "user-agent": "Desktop Test Browser",
          "sec-fetch-site": "same-site",
        },
      }
    );

    assert.equal(startResponse.status, 302);
    const startCookie = startResponse.headers.get("set-cookie");
    assert.ok(startCookie);

    const authLocation = new URL(startResponse.headers.get("location"));
    const signedState = authLocation.searchParams.get("state");
    const state = verifySignedState(config.session.secret, signedState);

    assert.ok(state.authTraceId);
    assert.ok(state.sessionId);

    const callbackResponse = await fetch(
      `${baseUrl}/auth/ebay/callback?code=demo-code&state=${encodeURIComponent(
        signedState
      )}`,
      {
        headers: {
          cookie: startCookie,
          origin: "https://auth.example.com",
          referer: authLocation.toString(),
          "user-agent": "Desktop Test Browser",
          "sec-fetch-site": "cross-site",
        },
      }
    );

    assert.equal(callbackResponse.status, 200);
    const callbackHtml = await callbackResponse.text();
    assert.match(
      callbackHtml,
      new RegExp(`${AUTH_TRACE_QUERY_PARAM}=${state.authTraceId}`)
    );
    assert.doesNotMatch(callbackHtml, /refresh-token-1/);
    assert.doesNotMatch(callbackHtml, /access-for-demo-code/);

    const callbackCookie = callbackResponse.headers.get("set-cookie") || startCookie;
    const statusResponse = await fetch(
      `${baseUrl}/api/oauth/ebay/status?${AUTH_TRACE_QUERY_PARAM}=${state.authTraceId}`,
      {
        headers: {
          cookie: callbackCookie,
          origin: "https://app.example.com",
          referer: "https://app.example.com/app",
          "user-agent": "Desktop Test Browser",
          "sec-fetch-site": "same-site",
        },
      }
    );
    const statusPayload = await statusResponse.json();

    assert.equal(statusResponse.status, 200);
    assert.equal(statusPayload.session.hasCookie, true);
    assert.equal(statusPayload.tokenStatus.connected, true);
    assert.equal(statusPayload.authDebug.authTraceId, state.authTraceId);

    const traceItems = await authAuditLogger.listByTrace(state.authTraceId);
    assert.equal(traceItems.length, 3);
    assert.deepEqual(
      traceItems.map((item) => item.eventType),
      ["oauth_start", "oauth_callback", "oauth_status"]
    );

    const serialized = JSON.stringify(traceItems);
    assert.doesNotMatch(serialized, /refresh-token-1/);
    assert.doesNotMatch(serialized, /access-for-demo-code/);
    assert.doesNotMatch(serialized, new RegExp(state.sessionId));
    assert.match(serialized, /sessionIdPrefix/);
  });
});

test("oauth status logs mobile-style missing cookie after successful callback", async () => {
  const { app, authAuditLogger, config } = createApp();

  await withServer(app, async (baseUrl) => {
    const startResponse = await fetch(
      `${baseUrl}/auth/ebay/start?returnTo=${encodeURIComponent(
        "https://app.example.com/app"
      )}`,
      {
        redirect: "manual",
      }
    );

    const startCookie = startResponse.headers.get("set-cookie");
    const signedState = new URL(startResponse.headers.get("location")).searchParams.get(
      "state"
    );
    const state = verifySignedState(config.session.secret, signedState);

    await fetch(
      `${baseUrl}/auth/ebay/callback?code=mobile-code&state=${encodeURIComponent(
        signedState
      )}`,
      {
        headers: {
          cookie: startCookie,
          "user-agent": "Mobile Safari",
          "sec-fetch-site": "cross-site",
        },
      }
    );

    const statusResponse = await fetch(
      `${baseUrl}/api/oauth/ebay/status?${AUTH_TRACE_QUERY_PARAM}=${state.authTraceId}`,
      {
        headers: {
          "user-agent": "Mobile Safari",
          "sec-fetch-site": "cross-site",
        },
      }
    );
    const statusPayload = await statusResponse.json();

    assert.equal(statusResponse.status, 200);
    assert.equal(statusPayload.session.hasCookie, false);
    assert.equal(statusPayload.tokenStatus.connected, false);
    assert.equal(statusPayload.authDebug.hasIncomingCookie, false);
    assert.equal(statusPayload.authDebug.hasSessionRecord, false);

    const traceItems = await authAuditLogger.listByTrace(state.authTraceId);
    const statusEvent = traceItems.find((item) => item.eventType === "oauth_status");

    assert.ok(statusEvent);
    assert.equal(statusEvent.payload.hasIncomingCookie, false);
    assert.equal(statusEvent.payload.connected, false);
    assert.equal(statusEvent.payload.storageDriver, "memory");
  });
});
