const { Firestore } = require("@google-cloud/firestore");
const { decryptJson, encryptJson } = require("./crypto");

class InMemoryTokenVault {
  constructor(secret) {
    this.secret = secret;
    this.tokens = new Map();
  }

  async initializeSession(userKey, sessionData) {
    const existing = this.tokens.get(userKey) || {};
    this.tokens.set(userKey, {
      ...existing,
      ...sessionData,
      updatedAt: sessionData.updatedAt || new Date().toISOString(),
    });
  }

  async save(userKey, tokenPayload, sessionData = {}) {
    const existing = this.tokens.get(userKey) || {};
    this.tokens.set(userKey, {
      ...existing,
      ...sessionData,
      encryptedPayload: encryptJson(tokenPayload, this.secret),
      connected: true,
      hasRefreshToken: typeof tokenPayload.refresh_token === "string",
      accessTokenExpiresIn: tokenPayload.expires_in || null,
      scope: tokenPayload.scope || null,
      obtainedAt: tokenPayload.obtainedAt || new Date().toISOString(),
      updatedAt: sessionData.updatedAt || new Date().toISOString(),
      environment: existing.environment || sessionData.environment || null,
    });
  }

  async get(userKey) {
    const record = this.tokens.get(userKey);
    if (!record?.encryptedPayload) {
      return null;
    }
    return decryptJson(record.encryptedPayload, this.secret);
  }

  async disconnect(userKey) {
    this.tokens.delete(userKey);
  }

  async getStatus(userKey) {
    const record = this.tokens.get(userKey);
    if (!record) {
      return { connected: false, hasSession: false };
    }
    return {
      connected: Boolean(record.encryptedPayload),
      hasSession: true,
      sellerKey: record.sellerKey || null,
      sellerUserId: record.sellerUserId || null,
      sellerUsername: record.sellerUsername || null,
      registrationMarketplaceId: record.registrationMarketplaceId || null,
      hasRefreshToken: Boolean(record.hasRefreshToken),
      accessTokenExpiresIn: record.accessTokenExpiresIn || null,
      scope: record.scope || null,
      obtainedAt: record.obtainedAt || null,
      updatedAt: record.updatedAt || null,
      createdAt: record.createdAt || null,
      lastSeenAt: record.lastSeenAt || null,
      expiresAt: record.expiresAt || null,
      environment: record.environment || null,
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

  async initializeSession(userKey, sessionData) {
    const storedAt = new Date().toISOString();
    await this.getDoc(userKey).set(
      {
        updatedAt: sessionData.updatedAt || storedAt,
        ...sessionData,
      },
      { merge: true }
    );
  }

  async save(userKey, tokenPayload, sessionData = {}) {
    const storedAt = new Date().toISOString();
    await this.getDoc(userKey).set(
      {
        ...sessionData,
        encryptedPayload: encryptJson(tokenPayload, this.secret),
        connected: true,
        environment: this.environment,
        hasRefreshToken: typeof tokenPayload.refresh_token === "string",
        accessTokenExpiresIn: tokenPayload.expires_in || null,
        scope: tokenPayload.scope || null,
        obtainedAt: tokenPayload.obtainedAt || storedAt,
        updatedAt: sessionData.updatedAt || storedAt,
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
      return { connected: false, hasSession: false };
    }

    const data = snapshot.data() || {};
    return {
      connected: Boolean(data.encryptedPayload),
      hasSession: true,
      sellerKey: data.sellerKey || null,
      sellerUserId: data.sellerUserId || null,
      sellerUsername: data.sellerUsername || null,
      registrationMarketplaceId: data.registrationMarketplaceId || null,
      hasRefreshToken: Boolean(data.hasRefreshToken),
      accessTokenExpiresIn: data.accessTokenExpiresIn || null,
      scope: data.scope || null,
      obtainedAt: data.obtainedAt || null,
      updatedAt: data.updatedAt || null,
      createdAt: data.createdAt || null,
      lastSeenAt: data.lastSeenAt || null,
      expiresAt: data.expiresAt || null,
      environment: data.environment || this.environment,
    };
  }

  async disconnect(userKey) {
    await this.getDoc(userKey).delete();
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
