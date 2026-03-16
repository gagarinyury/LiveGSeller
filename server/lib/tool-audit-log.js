const { randomUUID } = require("node:crypto");
const { Firestore } = require("@google-cloud/firestore");
const {
  auditEventSchema,
  traceQuerySchema,
} = require("./agent-contract-schemas");

function buildTimestamp(existing = null) {
  const timestamp = new Date().toISOString();
  return {
    createdAt: existing?.createdAt || timestamp,
    updatedAt: timestamp,
  };
}

class InMemoryToolAuditStore {
  constructor(environment) {
    this.environment = environment;
    this.records = new Map();
  }

  async create(input) {
    const parsed = auditEventSchema.parse(input);
    const eventId = parsed.eventId || randomUUID();
    const record = {
      ...parsed,
      eventId,
      environment: this.environment,
      timestamp: parsed.timestamp || new Date().toISOString(),
      ...buildTimestamp(null),
    };
    this.records.set(eventId, record);
    return record;
  }

  async listBySeller(sellerKey, rawFilters = {}) {
    const filters = traceQuerySchema.parse(rawFilters);
    return [...this.records.values()]
      .filter((record) => record.sellerKey === sellerKey)
      .filter((record) => !filters.traceId || record.traceId === filters.traceId)
      .filter((record) => !filters.draftId || record.draftId === filters.draftId)
      .filter((record) => !filters.toolName || record.toolName === filters.toolName)
      .filter(
        (record) =>
          !filters.functionCallId ||
          record.functionCallId === filters.functionCallId
      )
      .sort((left, right) => String(right.timestamp).localeCompare(String(left.timestamp)))
      .slice(0, filters.limit);
  }
}

class FirestoreToolAuditStore {
  constructor({ projectId, databaseId, collectionName, environment }) {
    this.environment = environment;
    this.firestore = new Firestore({
      projectId: projectId || undefined,
      databaseId,
    });
    this.collection = this.firestore.collection(collectionName);
  }

  getDoc(eventId) {
    return this.collection.doc(encodeURIComponent(eventId));
  }

  async create(input) {
    const parsed = auditEventSchema.parse(input);
    const eventId = parsed.eventId || randomUUID();
    const record = {
      ...parsed,
      eventId,
      environment: this.environment,
      timestamp: parsed.timestamp || new Date().toISOString(),
      ...buildTimestamp(null),
    };
    await this.getDoc(eventId).set(record);
    return record;
  }

  async listBySeller(sellerKey, rawFilters = {}) {
    const filters = traceQuerySchema.parse(rawFilters);
    const snapshot = await this.collection.where("sellerKey", "==", sellerKey).get();
    return snapshot.docs
      .map((doc) => doc.data() || null)
      .filter(Boolean)
      .filter((record) => !filters.traceId || record.traceId === filters.traceId)
      .filter((record) => !filters.draftId || record.draftId === filters.draftId)
      .filter((record) => !filters.toolName || record.toolName === filters.toolName)
      .filter(
        (record) =>
          !filters.functionCallId ||
          record.functionCallId === filters.functionCallId
      )
      .sort((left, right) => String(right.timestamp).localeCompare(String(left.timestamp)))
      .slice(0, filters.limit);
  }
}

function createToolAuditStore(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreToolAuditStore({
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.toolAuditCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryToolAuditStore(config.ebay.environment);
}

function normalizeError(error) {
  if (!error) {
    return null;
  }
  const normalized = {
    code: error.code || "INTERNAL_ERROR",
    message:
      error.message || (typeof error === "string" ? error : "Unexpected error."),
  };
  if (error.details !== undefined) {
    normalized.details = error.details;
  }
  return normalized;
}

function stripUndefinedDeep(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => stripUndefinedDeep(entry));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, stripUndefinedDeep(entry)])
    );
  }
  return value;
}

function createToolAuditLogger(config) {
  const store = createToolAuditStore(config);

  function createTraceId() {
    return randomUUID();
  }

  async function record(input) {
    const event = auditEventSchema.parse(
      stripUndefinedDeep({
        ...input,
        error: normalizeError(input.error),
        timestamp: input.timestamp || new Date().toISOString(),
      })
    );
    const record = await store.create(event);
    console.log(
      JSON.stringify({
        ok: true,
        kind: "agent_audit_event",
        ...record,
      })
    );
    return record;
  }

  async function listBySeller(sellerKey, filters = {}) {
    return store.listBySeller(sellerKey, filters);
  }

  return {
    createTraceId,
    listBySeller,
    normalizeError,
    record,
    store,
  };
}

module.exports = {
  createToolAuditLogger,
  createToolAuditStore,
};
