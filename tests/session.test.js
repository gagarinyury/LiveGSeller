const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSessionManager,
  parseCookies,
  serializeCookie,
} = require("../server/lib/session");

function createConfig(overrides = {}) {
  return {
    publicBaseUrl: "https://app.example.com",
    frontendOrigin: "https://app.example.com",
    ebay: {
      environment: "sandbox",
    },
    session: {
      maxAgeDays: 14,
      cookieName: "ebaygemini_session",
      secret: "test-session-secret",
    },
    ...overrides,
  };
}

test("parseCookies decodes values and ignores malformed cookie segments", () => {
  const cookies = parseCookies(
    "plain=value; encoded=hello%20world; broken; another=a%3Db"
  );

  assert.deepEqual(cookies, {
    plain: "value",
    encoded: "hello world",
    another: "a=b",
  });
});

test("serializeCookie writes the expected cookie attributes", () => {
  const cookie = serializeCookie("session", "value with spaces", {
    maxAge: 60.9,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "None",
    expires: new Date("2026-01-01T00:00:00.000Z"),
  });

  assert.equal(
    cookie,
    "session=value%20with%20spaces; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=None; Expires=Thu, 01 Jan 2026 00:00:00 GMT"
  );
});

test("session manager writes a signed cookie and reads the same session id back", () => {
  const manager = createSessionManager(createConfig());
  const headers = {};
  const res = {
    setHeader(name, value) {
      headers[name] = value;
    },
  };

  manager.writeSessionCookie(res, "session-123");

  const setCookie = headers["Set-Cookie"];
  assert.match(
    setCookie,
    /^ebaygemini_session=session-123\.[A-Za-z0-9_-]+; Max-Age=1209600; Path=\/; HttpOnly; Secure; SameSite=None$/
  );

  const sessionId = manager.readSessionId({
    headers: {
      cookie: setCookie,
    },
  });

  assert.equal(sessionId, "session-123");
});

test("session manager ignores tampered cookies and clears the session cookie correctly", () => {
  const manager = createSessionManager(createConfig());
  const headers = {};
  const res = {
    setHeader(name, value) {
      headers[name] = value;
    },
  };

  manager.writeSessionCookie(res, "session-456");
  const originalCookie = headers["Set-Cookie"];
  const tamperedCookie = originalCookie.replace("session-456", "session-999");

  assert.equal(
    manager.readSessionId({
      headers: {
        cookie: tamperedCookie,
      },
    }),
    null
  );

  manager.clearSessionCookie(res);
  assert.equal(
    headers["Set-Cookie"],
    "ebaygemini_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=None; Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  );
});

test("sanitizeReturnTo allows same-origin URLs and blocks open redirects", () => {
  const manager = createSessionManager(createConfig());

  assert.equal(
    manager.sanitizeReturnTo("https://app.example.com/onboarding?step=2"),
    "https://app.example.com/onboarding?step=2"
  );
  assert.equal(
    manager.sanitizeReturnTo("https://evil.example.org/phish"),
    "https://app.example.com"
  );
  assert.equal(manager.sanitizeReturnTo("not a url"), "https://app.example.com");
});
