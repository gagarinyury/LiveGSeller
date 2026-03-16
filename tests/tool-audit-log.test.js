const test = require("node:test");
const assert = require("node:assert/strict");

const { createToolAuditLogger } = require("../server/lib/tool-audit-log");

function createConfig() {
  return {
    ebay: {
      environment: "sandbox",
    },
    storage: {
      driver: "memory",
      toolAuditCollection: "toolAuditEvents",
    },
  };
}

test("tool audit logger records normalized JSON events and lists them by seller", async () => {
  const logger = createToolAuditLogger(createConfig());
  const traceId = logger.createTraceId();

  const record = await logger.record({
    traceId,
    sessionId: "session-1",
    sellerKey: "seller-1",
    draftId: "draft-1",
    toolName: "publish_listing",
    eventType: "tool_requested",
    status: "received",
    source: "backend_runtime",
    payload: {
      rawArgs: {
        draftId: "draft-1",
      },
    },
  });

  assert.equal(record.traceId, traceId);
  assert.equal(record.draftId, "draft-1");
  assert.equal(record.toolName, "publish_listing");
  assert.equal(record.eventType, "tool_requested");

  const items = await logger.listBySeller("seller-1", {
    traceId,
    toolName: "publish_listing",
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].eventId, record.eventId);
});

test("tool audit logger normalizes errors before persistence", async () => {
  const logger = createToolAuditLogger(createConfig());

  const record = await logger.record({
    traceId: logger.createTraceId(),
    sessionId: "session-1",
    sellerKey: "seller-1",
    eventType: "tool_failed",
    status: "failed",
    source: "backend_runtime",
    error: new Error("boom"),
    payload: null,
  });

  assert.equal(record.error.code, "INTERNAL_ERROR");
  assert.equal(record.error.message, "boom");
});

test("tool audit logger strips undefined nested fields before persistence", async () => {
  const logger = createToolAuditLogger(createConfig());

  const error = new Error("boom");
  error.code = "TEST_ERROR";
  error.details = undefined;

  const record = await logger.record({
    traceId: logger.createTraceId(),
    sessionId: "session-1",
    sellerKey: "seller-1",
    eventType: "tool_failed",
    status: "failed",
    source: "backend_runtime",
    error,
    payload: {
      route: "POST /api/gemini/tools/execute",
      ignored: undefined,
    },
  });

  assert.equal(record.error.code, "TEST_ERROR");
  assert.equal("details" in record.error, false);
  assert.deepEqual(record.payload, {
    route: "POST /api/gemini/tools/execute",
  });
});
