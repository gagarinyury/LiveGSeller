const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const { createToolAuditLogger } = require("../server/lib/tool-audit-log");
const { createAgentStateMachine } = require("../server/agent/state-machine");
const { createAgentRouter } = require("../server/routes/agent");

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

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await callback(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

function createApp() {
  const toolAuditLogger = createToolAuditLogger(createConfig());
  const stateMachine = createAgentStateMachine();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/agent",
    createAgentRouter({
      agentContextBuilder: {
        async build(input) {
          return {
            draftId: input.draftId || "draft-1",
            draft: {
              title: "Apple MacBook Air M4",
              categoryId: "111422",
              condition: "used_excellent",
              price: null,
              description: "",
              photos: [],
              itemSpecifics: {
                Marque: "Apple",
              },
            },
            validation: {
              valid: false,
              recommendedStatus: "draft",
              missingFields: ["price"],
              missingAspectNames: ["Taille d'écran"],
              warnings: [],
            },
            requiredAspectNames: ["Marque", "Taille d'écran"],
            sellerReadiness: {
              completed: true,
              hasMerchantLocation: true,
              hasPaymentPolicy: true,
              hasReturnPolicy: true,
              hasFulfillmentPolicy: true,
            },
          };
        },
      },
      agentPlanner: {
        async plan(input, context, summary) {
          const traceId = input.traceId || toolAuditLogger.createTraceId();
          await toolAuditLogger.record({
            traceId,
            sessionId: context.sessionId,
            sellerKey: context.sellerKey,
            draftId: summary.draftId || null,
            eventType: "planner_validated",
            status: "validated",
            source: "planner",
            payload: {
              mode: "test",
            },
          });
          return {
            traceId,
            output: {
              draftPatch: {},
              nextQuestion: "What price do you want to list it for?",
              toolIntent: {
                toolName: "estimate_market_price",
                args: {
                  query: "Apple MacBook Air M4",
                },
              },
              reasonSummary: "Planner selected the pricing step.",
              doneForNow: false,
            },
          };
        },
      },
      agentStateMachine: stateMachine,
      sellerContextService: {
        async resolve() {
          return {
            sellerKey: "seller-1",
          };
        },
      },
      toolAuditLogger,
      async requireConnectedSession() {
        return {
          sessionId: "session-1",
        };
      },
    })
  );
  return {
    app,
    toolAuditLogger,
  };
}

test("agent plan-next-step returns validated planner output and emits trace events", async () => {
  const { app, toolAuditLogger } = createApp();

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/agent/plan-next-step`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        draftId: "draft-1",
        latestUserMessage: "How much should I ask?",
      }),
    });
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.summary.draftId, "draft-1");
    assert.equal(payload.planner.toolIntent.toolName, "estimate_market_price");
    assert.match(payload.planner.nextQuestion, /price/i);

    const traceItems = await toolAuditLogger.listBySeller("seller-1", {
      traceId: payload.traceId,
    });
    assert.ok(
      traceItems.some((item) => item.eventType === "planner_validated")
    );
  });
});

test("agent live-event and trace endpoints persist and return session-scoped audit records", async () => {
  const { app } = createApp();

  await withServer(app, async (baseUrl) => {
    const eventResponse = await fetch(`${baseUrl}/api/agent/live-event`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        traceId: "trace-1",
        eventType: "live_session_started",
        payload: {
          source: "test",
        },
      }),
    });
    const eventPayload = await eventResponse.json();

    assert.equal(eventResponse.status, 201);
    assert.equal(eventPayload.ok, true);
    assert.equal(eventPayload.event.eventType, "live_session_started");

    const traceResponse = await fetch(
      `${baseUrl}/api/agent/trace?traceId=trace-1&limit=10`
    );
    const tracePayload = await traceResponse.json();

    assert.equal(traceResponse.status, 200);
    assert.equal(tracePayload.ok, true);
    assert.equal(tracePayload.total, 1);
    assert.equal(tracePayload.items[0].traceId, "trace-1");
  });
});

test("agent live-event accepts tool response lifecycle events with distinct statuses", async () => {
  const { app } = createApp();

  await withServer(app, async (baseUrl) => {
    const startedResponse = await fetch(`${baseUrl}/api/agent/live-event`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        traceId: "trace-tool-response",
        functionCallId: "fc-1",
        toolName: "start_or_continue_listing",
        eventType: "live_tool_response_send_started",
        payload: {
          responseKind: "success",
        },
      }),
    });
    const startedPayload = await startedResponse.json();

    assert.equal(startedResponse.status, 201);
    assert.equal(startedPayload.ok, true);
    assert.equal(startedPayload.event.status, "started");

    const failedResponse = await fetch(`${baseUrl}/api/agent/live-event`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        traceId: "trace-tool-response",
        functionCallId: "fc-1",
        toolName: "start_or_continue_listing",
        eventType: "live_tool_response_send_failed",
        payload: {
          responseKind: "success",
        },
        error: {
          code: "LIVE_TOOL_RESPONSE_SEND_FAILED",
          message: "socket closed",
        },
      }),
    });
    const failedPayload = await failedResponse.json();

    assert.equal(failedResponse.status, 201);
    assert.equal(failedPayload.ok, true);
    assert.equal(failedPayload.event.status, "failed");
  });
});
