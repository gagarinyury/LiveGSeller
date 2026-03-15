const { Firestore } = require("@google-cloud/firestore");

class InMemoryOnboardingStore {
  constructor() {
    this.records = new Map();
  }

  async get(sellerKey) {
    return this.records.get(sellerKey) || null;
  }

  async save(sellerKey, defaults, metadata = {}) {
    const existing = this.records.get(sellerKey) || null;
    const storedAt = new Date().toISOString();
    const nextRecord = {
      sellerKey,
      defaults,
      completed: true,
      environment: metadata.environment || existing?.environment || null,
      createdAt: existing?.createdAt || storedAt,
      updatedAt: storedAt,
    };
    this.records.set(sellerKey, nextRecord);
    return nextRecord;
  }
}

class FirestoreOnboardingStore {
  constructor({ projectId, databaseId, collectionName, environment }) {
    this.environment = environment;
    this.firestore = new Firestore({
      projectId: projectId || undefined,
      databaseId,
    });
    this.collection = this.firestore.collection(collectionName);
  }

  getDoc(sellerKey) {
    return this.collection.doc(encodeURIComponent(sellerKey));
  }

  async get(sellerKey) {
    const snapshot = await this.getDoc(sellerKey).get();
    if (!snapshot.exists) {
      return null;
    }
    return snapshot.data() || null;
  }

  async save(sellerKey, defaults, metadata = {}) {
    const existing = await this.get(sellerKey);
    const storedAt = new Date().toISOString();
    const nextRecord = {
      sellerKey,
      defaults,
      completed: true,
      environment: metadata.environment || this.environment,
      createdAt: existing?.createdAt || storedAt,
      updatedAt: storedAt,
    };

    await this.getDoc(sellerKey).set(nextRecord, { merge: true });
    return nextRecord;
  }
}

function createOnboardingStore(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreOnboardingStore({
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.onboardingCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryOnboardingStore();
}

module.exports = {
  createOnboardingStore,
};
