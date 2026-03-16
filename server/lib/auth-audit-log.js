const { randomUUID } = require("node:crypto");
const { Firestore } = require("@google-cloud/firestore");
const { z } = require("zod");

const isoDateTimeSchema = z.string().datetime({ offset: true });

const authAuditEventSchema = z.object({
  eventId: z.string().min(1).optional(),
  authTraceId: z.string().min(1),
  eventType: z.enum(["oauth_start", "oauth_callback", "oauth_status"]),
  status: z.enum(["started", "succeeded", "failed", "info"]),
  payload: z.unknown().nullable().default(null),
  error: z
    .object({
      code: z.string().min(1),
      message: z.string().min(1),
      details: z.unknown().optional(),
    })
    .nullable()
    .default(null),
  timestamp: isoDateTimeSchema.optional(),
});

class InMemoryAuthAuditStore {
  constructor(environment) {
    this.environment = environment;
    this.records = new Map();
  }

  async create(input) {
    const parsed = authAuditEventSchema.parse(input);
    const eventId = parsed.eventId || randomUUID();
    const record = {
      ...parsed,
      eventId,
      environment: this.environment,
      timestamp: parsed.timestamp || new Date().toISOString(),
    };
    this.records.set(eventId, record);
    return record;
  }

  async listByTrace(authTraceId, limit = 50) {
    const cappedLimit = Math.max(1, Math.min(Number(limit) || 50, 200));
    return [...this.records.values()]
      .filter((record) => record.authTraceId === authTraceId)
      .sort((left, right) =>
        String(left.timestamp).localeCompare(String(right.timestamp))
      )
      .slice(0, cappedLimit);
  }
}

class FirestoreAuthAuditStore {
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
    const parsed = authAuditEventSchema.parse(input);
    const eventId = parsed.eventId || randomUUID();
    const record = {
      ...parsed,
      eventId,
      environment: this.environment,
      timestamp: parsed.timestamp || new Date().toISOString(),
    };
    await this.getDoc(eventId).set(record);
    return record;
  }

  async listByTrace(authTraceId, limit = 50) {
    const cappedLimit = Math.max(1, Math.min(Number(limit) || 50, 200));
    const snapshot = await this.collection
      .where("authTraceId", "==", authTraceId)
      .get();

    return snapshot.docs
      .map((doc) => doc.data() || null)
      .filter(Boolean)
      .sort((left, right) =>
        String(left.timestamp).localeCompare(String(right.timestamp))
      )
      .slice(0, cappedLimit);
  }
}

function normalizeError(error) {
  if (!error) {
    return null;
  }
  return {
    code: error.code || "INTERNAL_ERROR",
    message:
      error.message || (typeof error === "string" ? error : "Unexpected error."),
    details: error.details,
  };
}

function createNoopAuthAuditLogger() {
  return {
    createTraceId() {
      return randomUUID();
    },
    async listByTrace() {
      return [];
    },
    normalizeError,
    async record() {
      return null;
    },
  };
}

function createAuthAuditStore(config) {
  if (config.storage.driver === "firestore") {
    return new FirestoreAuthAuditStore({
      projectId: config.storage.projectId,
      databaseId: config.storage.databaseId,
      collectionName: config.storage.authAuditCollection,
      environment: config.ebay.environment,
    });
  }

  return new InMemoryAuthAuditStore(config.ebay.environment);
}

function createAuthAuditLogger(config) {
  if (!config.auth?.debugLogging) {
    return createNoopAuthAuditLogger();
  }

  const store = createAuthAuditStore(config);

  return {
    createTraceId() {
      return randomUUID();
    },
    async listByTrace(authTraceId, limit = 50) {
      return store.listByTrace(authTraceId, limit);
    },
    normalizeError,
    async record(input) {
      const event = authAuditEventSchema.parse({
        ...input,
        error: normalizeError(input.error),
        timestamp: input.timestamp || new Date().toISOString(),
      });
      const record = await store.create(event);
      console.log(
        JSON.stringify({
          ok: true,
          kind: "auth_audit_event",
          ...record,
        })
      );
      return record;
    },
  };
}

module.exports = {
  createAuthAuditLogger,
  createAuthAuditStore,
  createNoopAuthAuditLogger,
  normalizeError,
};
