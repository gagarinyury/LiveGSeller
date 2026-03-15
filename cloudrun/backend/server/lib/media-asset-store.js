const { randomUUID } = require("node:crypto");
const { Firestore } = require("@google-cloud/firestore");
const { AppError } = require("./app-error");

function buildTimestamps(existing = null) {
  const now = new Date().toISOString();
  return {
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

function assertMediaOwnership(record, sellerKey, assetId) {
  if (!record || record.sellerKey !== sellerKey || record.deletedAt) {
    throw new AppError({
      status: 404,
      code: "MEDIA_ASSET_NOT_FOUND",
      message: "Media asset not found for the connected seller.",
      details: {
        assetId,
      },
    });
  }
}

class InMemoryMediaAssetStore {
  constructor(environment) {
    this.environment = environment;
    this.records = new Map();
  }

  async create(sellerKey, input) {
    const assetId = randomUUID();
    const record = {
      assetId,
      sellerKey,
      draftId: input.draftId || null,
      assetName: input.assetName,
      url: input.url,
      mimeType: input.mimeType,
      contentLength: input.contentLength || null,
      originalFileName: input.originalFileName || null,
      deletedAt: null,
      environment: input.environment || this.environment,
      ...buildTimestamps(null),
    };
    this.records.set(assetId, record);
    return record;
  }

  async getById(assetId) {
    return this.records.get(assetId) || null;
  }

  async listBySeller(sellerKey, { includeDeleted = false } = {}) {
    return [...this.records.values()]
      .filter((record) => record.sellerKey === sellerKey)
      .filter((record) => includeDeleted || !record.deletedAt)
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
  }

  async update(assetId, sellerKey, updater) {
    const existing = await this.getById(assetId);
    assertMediaOwnership(existing, sellerKey, assetId);
    const next = updater(existing);
    const record = {
      ...existing,
      ...next,
      ...buildTimestamps(existing),
    };
    this.records.set(assetId, record);
    return record;
  }
}

class FirestoreMediaAssetStore {
  constructor({ projectId, databaseId, collectionName, environment }) {
    this.environment = environment;
    this.firestore = new Firestore({
      projectId: projectId || undefined,
      databaseId,
    });
    this.collection = this.firestore.collection(collectionName);
  }

  getDoc(assetId) {
    return this.collection.doc(encodeURIComponent(assetId));
  }

  async create(sellerKey, input) {
    const assetId = randomUUID();
    const record = {
      assetId,
      sellerKey,
      draftId: input.draftId || null,
      assetName: input.assetName,
      url: input.url,
      mimeType: input.mimeType,
      contentLength: input.contentLength || null,
      originalFileName: input.originalFileName || null,
      deletedAt: null,
      environment: input.environment || this.environment,
      ...buildTimestamps(null),
    };
    await this.getDoc(assetId).set(record);
    return record;
  }

  async getById(assetId) {
    const snapshot = await this.getDoc(assetId).get();
    if (!snapshot.exists) {
      return null;
    }
    return snapshot.data() || null;
  }

  async listBySeller(sellerKey, { includeDeleted = false } = {}) {
    const snapshot = await this.collection
      .where("sellerKey", "==", sellerKey)
      .get();
    return snapshot.docs
      .map((doc) => doc.data() || null)
      .filter(Boolean)
      .filter((record) => includeDeleted || !record.deletedAt)
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
  }

  async update(assetId, sellerKey, updater) {
    const existing = await this.getById(assetId);
    assertMediaOwnership(existing, sellerKey, assetId);
    const next = updater(existing);
    const record = {
      ...existing,
      ...next,
      ...buildTimestamps(existing),
    };
    await this.getDoc(assetId).set(record, { merge: true });
    return record;
  }
}

function createMediaAssetStore(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreMediaAssetStore({
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.mediaAssetCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryMediaAssetStore(config.ebay.environment);
}

module.exports = {
  createMediaAssetStore,
};
