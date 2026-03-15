const { Firestore } = require("@google-cloud/firestore");
const { decryptJson, encryptJson } = require("./crypto");

class InMemoryTokenVault {
  constructor(secret) {
    this.secret = secret;
    this.tokens = new Map();
  }

  async save(userKey, tokenPayload) {
    this.tokens.set(userKey, encryptJson(tokenPayload, this.secret));
  }

  async get(userKey) {
    const payload = this.tokens.get(userKey);
    if (!payload) {
      return null;
    }
    return decryptJson(payload, this.secret);
  }

  async getStatus(userKey) {
    const token = await this.get(userKey);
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

class FirestoreTokenVault {
  constructor({ secret, projectId, databaseId, collectionName, environment }) {
    this.secret = secret;
    this.environment = environment;
    this.firestore = new Firestore({
      projectId: projectId || undefined,
      databaseId,
    });
    this.collection = this.firestore.collection(collectionName);
  }

  getDoc(userKey) {
    return this.collection.doc(encodeURIComponent(userKey));
  }

  async save(userKey, tokenPayload) {
    const storedAt = new Date().toISOString();
    await this.getDoc(userKey).set(
      {
        encryptedPayload: encryptJson(tokenPayload, this.secret),
        environment: this.environment,
        hasRefreshToken: typeof tokenPayload.refresh_token === "string",
        accessTokenExpiresIn: tokenPayload.expires_in || null,
        scope: tokenPayload.scope || null,
        obtainedAt: tokenPayload.obtainedAt || storedAt,
        updatedAt: storedAt,
      },
      { merge: true }
    );
  }

  async get(userKey) {
    const snapshot = await this.getDoc(userKey).get();
    if (!snapshot.exists) {
      return null;
    }
    const payload = snapshot.get("encryptedPayload");
    if (typeof payload !== "string" || payload.length === 0) {
      return null;
    }
    return decryptJson(payload, this.secret);
  }

  async getStatus(userKey) {
    const snapshot = await this.getDoc(userKey).get();
    if (!snapshot.exists) {
      return { connected: false };
    }

    const data = snapshot.data() || {};
    return {
      connected: true,
      hasRefreshToken: Boolean(data.hasRefreshToken),
      accessTokenExpiresIn: data.accessTokenExpiresIn || null,
      scope: data.scope || null,
      obtainedAt: data.obtainedAt || null,
      updatedAt: data.updatedAt || null,
      environment: data.environment || this.environment,
    };
  }
}

function createTokenVault(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreTokenVault({
      secret: config.ebay.tokenEncryptionKey,
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.tokenCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryTokenVault(config.ebay.tokenEncryptionKey);
}

module.exports = {
  createTokenVault,
  FirestoreTokenVault,
  InMemoryTokenVault,
};
