const {
  randomId,
  signValue,
  verifySignedValue,
} = require("./crypto");

function parseCookies(header = "") {
  return header
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((acc, item) => {
      const separatorIndex = item.indexOf("=");
      if (separatorIndex <= 0) {
        return acc;
      }
      const key = item.slice(0, separatorIndex).trim();
      const value = item.slice(separatorIndex + 1).trim();
      acc[key] = decodeURIComponent(value);
      return acc;
    }, {});
}

function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];

  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (options.path) {
    parts.push(`Path=${options.path}`);
  }
  if (options.httpOnly) {
    parts.push("HttpOnly");
  }
  if (options.secure) {
    parts.push("Secure");
  }
  if (options.sameSite) {
    parts.push(`SameSite=${options.sameSite}`);
  }
  if (options.expires) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }

  return parts.join("; ");
}

function createSessionManager(config) {
  const maxAgeMs = config.session.maxAgeDays * 24 * 60 * 60 * 1000;
  const secure = config.publicBaseUrl.startsWith("https://");

  function getCookieOptions(overrides = {}) {
    const base = {
      httpOnly: true,
      path: "/",
      sameSite: "None",
      secure,
      maxAge: Math.floor(maxAgeMs / 1000),
    };
    return { ...base, ...overrides };
  }

  function readSessionId(req) {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const signed = cookies[config.session.cookieName];
      if (!signed) {
        return null;
      }
      return verifySignedValue(config.session.secret, signed);
    } catch (_error) {
      return null;
    }
  }

  function writeSessionCookie(res, sessionId, overrides = {}) {
    const signedValue = signValue(config.session.secret, sessionId);
    res.setHeader(
      "Set-Cookie",
      serializeCookie(
        config.session.cookieName,
        signedValue,
        getCookieOptions(overrides)
      )
    );
  }

  function clearSessionCookie(res) {
    res.setHeader(
      "Set-Cookie",
      serializeCookie(config.session.cookieName, "", {
        ...getCookieOptions({
          maxAge: 0,
          expires: new Date(0),
        }),
      })
    );
  }

  function createSessionId() {
    return randomId(24);
  }

  function buildSessionTimestamps(isNew = false) {
    const now = new Date();
    const payload = {
      updatedAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + maxAgeMs).toISOString(),
      environment: config.ebay.environment,
    };
    if (isNew) {
      payload.createdAt = payload.updatedAt;
    }
    return payload;
  }

  function sanitizeReturnTo(url) {
    try {
      const parsed = new URL(url);
      if (parsed.origin === config.frontendOrigin) {
        return parsed.toString();
      }
    } catch (_error) {}
    return config.frontendOrigin;
  }

  return {
    buildSessionTimestamps,
    clearSessionCookie,
    createSessionId,
    getCookieOptions,
    maxAgeMs,
    readSessionId,
    sanitizeReturnTo,
    writeSessionCookie,
  };
}

module.exports = {
  createSessionManager,
  parseCookies,
  serializeCookie,
};
