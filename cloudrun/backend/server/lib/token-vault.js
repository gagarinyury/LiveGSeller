const { decryptJson, encryptJson } = require("./crypto");

class InMemoryTokenVault {
  constructor(secret) {
    this.secret = secret;
    this.tokens = new Map();
  }

  save(userKey, tokenPayload) {
    this.tokens.set(userKey, encryptJson(tokenPayload, this.secret));
  }

  get(userKey) {
    const payload = this.tokens.get(userKey);
    if (!payload) {
      return null;
    }
    return decryptJson(payload, this.secret);
  }

  getStatus(userKey) {
    const token = this.get(userKey);
    if (!token) {
      return { connected: false };
    }
    return {
      connected: true,
      hasRefreshToken: typeof token.refresh_token === "string",
      accessTokenExpiresIn: token.expires_in || null,
      scope: token.scope || null,
      obtainedAt: token.obtainedAt || null,
    };
  }
}

module.exports = {
  InMemoryTokenVault,
};
