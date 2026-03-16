const test = require("node:test");
const assert = require("node:assert/strict");

const { createAgentPlanner } = require("../server/agent/planner");

function createAuditLogger() {
  const records = [];
  return {
    records,
    createTraceId() {
      return `trace-${records.length + 1}`;
    },
    async record(input) {
      records.push(input);
      return input;
    },
  };
}

test("agent planner uses gemini_structured mode when AGENT_PLANNER_MODEL is set", async () => {
  const auditLogger = createAuditLogger();
  let generateContentCalls = 0;
  const planner = createAgentPlanner({
    config: {
      gemini: {
        plannerModel: "gemini-2.5-flash",
      },
    },
    aiClient: {
      models: {
        async generateContent() {
          generateContentCalls += 1;
          return {
            text: JSON.stringify({
              draftPatch: {
                title: "iPhone 13 Pro Max",
                description: "Auto-generated description.",
              },
              nextQuestion: null,
              toolIntent: {
                toolName: "suggest_ebay_category",
                args: {
                  query: "iPhone 13 Pro Max",
                },
              },
              reasonSummary: "Planner selected the next safe tool.",
              doneForNow: false,
            }),
          };
        },
      },
    },
    stateMachine: {
      buildDeterministicPlan() {
        return {
          draftPatch: {},
          nextQuestion: "fallback",
          toolIntent: null,
          reasonSummary: "fallback",
          doneForNow: false,
        };
      },
    },
    toolAuditLogger: auditLogger,
  });

  const result = await planner.plan(
    {
      latestUserMessage: "Sell my iPhone 13 Pro Max",
      recentToolName: "create_listing_draft",
      recentToolResult: {
        draftId: "draft-1",
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    },
    {
      draftId: "draft-1",
      knownFacts: {
        title: null,
        categoryId: null,
        condition: null,
        price: null,
        description: null,
        itemSpecificKeys: [],
        photoCount: 0,
      },
      validation: {
        valid: false,
        recommendedStatus: "draft",
        missingFields: ["title", "categoryId"],
        missingAspectNames: [],
        warnings: [],
      },
      requiredAspectNames: [],
      allowedConditionValues: [],
      allowedNextTools: ["suggest_ebay_category"],
      sellerReadiness: {
        connected: true,
        completed: true,
      },
    }
  );

  assert.equal(generateContentCalls, 1);
  assert.equal(result.output.toolIntent.toolName, "suggest_ebay_category");
  assert.equal(result.output.draftPatch.title, "iPhone 13 Pro Max");
  assert.ok(
    auditLogger.records.some(
      (record) =>
        record.eventType === "planner_validated" &&
        record.payload?.mode === "gemini_structured" &&
        record.payload?.model === "gemini-2.5-flash"
    )
  );
});
