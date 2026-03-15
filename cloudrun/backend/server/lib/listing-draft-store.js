const { randomUUID } = require("node:crypto");
const { Firestore } = require("@google-cloud/firestore");
const { AppError } = require("./app-error");
const { emptyListingDraft } = require("./listing-draft-schema");

function buildTimestamps(existing = null) {
  const now = new Date().toISOString();
  return {
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

function assertDraftOwnership(record, sellerKey, draftId) {
  if (!record || record.sellerKey !== sellerKey) {
    throw new AppError({
      status: 404,
      code: "LISTING_DRAFT_NOT_FOUND",
      message: "Listing draft not found for the connected seller.",
      details: {
        draftId,
      },
    });
  }
}

class InMemoryListingDraftStore {
  constructor(environment) {
    this.environment = environment;
    this.records = new Map();
  }

  async create(sellerKey, input = {}) {
    const draftId = randomUUID();
    const timestamps = buildTimestamps(null);
    const record = {
      draftId,
      sellerKey,
      status: input.status || "draft",
      draft: input.draft || { ...emptyListingDraft },
      validation: input.validation || null,
      mediaAssetIds: Array.isArray(input.mediaAssetIds) ? [...input.mediaAssetIds] : [],
      sku: input.sku || null,
      offerId: input.offerId || null,
      listingId: input.listingId || null,
      publishedAt: input.publishedAt || null,
      environment: input.environment || this.environment,
      ...timestamps,
    };
    this.records.set(draftId, record);
    return record;
  }

  async getById(draftId) {
    return this.records.get(draftId) || null;
  }

  async listBySeller(sellerKey, { includeArchived = false } = {}) {
    return [...this.records.values()]
      .filter((record) => record.sellerKey === sellerKey)
      .filter((record) => includeArchived || record.status !== "archived")
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
  }

  async update(draftId, sellerKey, updater) {
    const existing = await this.getById(draftId);
    assertDraftOwnership(existing, sellerKey, draftId);
    const next = updater(existing);
    const record = {
      ...existing,
      ...next,
      ...buildTimestamps(existing),
    };
    this.records.set(draftId, record);
    return record;
  }
}

class FirestoreListingDraftStore {
  constructor({ projectId, databaseId, collectionName, environment }) {
    this.environment = environment;
    this.firestore = new Firestore({
      projectId: projectId || undefined,
      databaseId,
    });
    this.collection = this.firestore.collection(collectionName);
  }

  getDoc(draftId) {
    return this.collection.doc(encodeURIComponent(draftId));
  }

  async create(sellerKey, input = {}) {
    const draftId = randomUUID();
    const timestamps = buildTimestamps(null);
    const record = {
      draftId,
      sellerKey,
      status: input.status || "draft",
      draft: input.draft || { ...emptyListingDraft },
      validation: input.validation || null,
      mediaAssetIds: Array.isArray(input.mediaAssetIds) ? [...input.mediaAssetIds] : [],
      sku: input.sku || null,
      offerId: input.offerId || null,
      listingId: input.listingId || null,
      publishedAt: input.publishedAt || null,
      environment: input.environment || this.environment,
      ...timestamps,
    };
    await this.getDoc(draftId).set(record);
    return record;
  }

  async getById(draftId) {
    const snapshot = await this.getDoc(draftId).get();
    if (!snapshot.exists) {
      return null;
    }
    return snapshot.data() || null;
  }

  async listBySeller(sellerKey, { includeArchived = false } = {}) {
    const snapshot = await this.collection
      .where("sellerKey", "==", sellerKey)
      .get();
    return snapshot.docs
      .map((doc) => doc.data() || null)
      .filter(Boolean)
      .filter((record) => includeArchived || record.status !== "archived")
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
  }

  async update(draftId, sellerKey, updater) {
    const existing = await this.getById(draftId);
    assertDraftOwnership(existing, sellerKey, draftId);
    const next = updater(existing);
    const record = {
      ...existing,
      ...next,
      ...buildTimestamps(existing),
    };
    await this.getDoc(draftId).set(record, { merge: true });
    return record;
  }
}

function createListingDraftStore(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreListingDraftStore({
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.listingDraftCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryListingDraftStore(config.ebay.environment);
}

module.exports = {
  createListingDraftStore,
};
