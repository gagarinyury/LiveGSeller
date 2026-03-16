const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createAgentStateMachine,
  ALLOWED_CONDITION_VALUES,
} = require("../server/agent/state-machine");

test("agent state machine asks only for still-missing fields and proposes safe next tools", () => {
  const stateMachine = createAgentStateMachine();
  const summary = stateMachine.summarize({
    draftId: "draft-1",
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
      missingFields: ["price", "photos"],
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
    latestUserMessage: "Price this MacBook Air",
  });

  assert.deepEqual(summary.allowedConditionValues, ALLOWED_CONDITION_VALUES);
  assert.ok(summary.allowedNextTools.includes("estimate_market_price"));
  assert.ok(summary.allowedNextTools.includes("validate_listing_draft"));

  const plan = stateMachine.buildDeterministicPlan(summary, {
    latestUserMessage: "Price this MacBook Air",
  });
  assert.equal(plan.toolIntent.toolName, "get_required_item_specifics");
  assert.match(plan.nextQuestion, /price/i);
});

test("agent state machine creates a draft first and folds safe tool results into draft patches", () => {
  const stateMachine = createAgentStateMachine();
  const summary = stateMachine.summarize({
    draftId: null,
    draft: {
      title: "",
      categoryId: null,
      condition: null,
      price: null,
      description: "",
      photos: [],
      itemSpecifics: {},
    },
    validation: {
      valid: false,
      recommendedStatus: "draft",
      missingFields: ["title", "categoryId", "price"],
      missingAspectNames: [],
      warnings: [],
    },
    requiredAspectNames: [],
    sellerReadiness: {
      completed: true,
    },
    latestUserMessage: "iPhone 13 Pro Max",
  });

  assert.ok(summary.allowedNextTools.includes("create_listing_draft"));

  const plan = stateMachine.buildDeterministicPlan(summary, {
    latestUserMessage: "iPhone 13 Pro Max",
    recentCategoryResult: {
      bestSuggestion: {
        categoryId: "9355",
      },
    },
    recentPricingResult: {
      suggestedPrice: 552,
    },
  });

  assert.equal(plan.toolIntent.toolName, "create_listing_draft");
  assert.equal(plan.draftPatch.title, "iPhone 13 Pro Max");
  assert.equal(plan.draftPatch.categoryId, "9355");
  assert.equal(plan.draftPatch.price, 552);
});

test("agent state machine rejects unsupported condition values", () => {
  const stateMachine = createAgentStateMachine();

  assert.throws(
    () =>
      stateMachine.summarize({
        draftId: "draft-1",
        draft: {
          condition: "mystery_condition",
        },
        validation: {
          valid: false,
          recommendedStatus: "draft",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
        },
        requiredAspectNames: [],
        sellerReadiness: {
          completed: false,
        },
      }),
    (error) => {
      assert.equal(error.code, "UNSUPPORTED_LISTING_CONDITION");
      return true;
    }
  );
});

test("agent state machine does not suggest category lookup from generic bootstrap intent text", () => {
  const stateMachine = createAgentStateMachine();
  const summary = stateMachine.summarize({
    draftId: "draft-1",
    draft: {
      title: "",
      categoryId: null,
      condition: null,
      price: null,
      description: "",
      photos: [],
      itemSpecifics: {},
    },
    validation: {
      valid: false,
      recommendedStatus: "draft",
      missingFields: ["title"],
      missingAspectNames: [],
      warnings: [],
    },
    requiredAspectNames: [],
    sellerReadiness: {
      completed: true,
    },
    latestUserMessage: "Start a new listing.",
  });

  assert.ok(!summary.allowedNextTools.includes("suggest_ebay_category"));

  const plan = stateMachine.buildDeterministicPlan(summary, {
    latestUserMessage: "Start a new listing.",
  });

  assert.notEqual(plan.toolIntent?.toolName, "suggest_ebay_category");
  assert.equal(plan.nextQuestion, "What title should I use for this listing?");
});
