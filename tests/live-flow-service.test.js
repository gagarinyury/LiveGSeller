const test = require("node:test");
const assert = require("node:assert/strict");

const { createLiveFlowService } = require("../server/gemini-tools/live-flow-service");

function createDraft(overrides = {}) {
  return {
    itemType: "phone",
    title: "Apple iPhone 13 Pro Max 256GB Blue",
    condition: "used_very_good",
    price: 552,
    quantity: 1,
    categoryId: "9355",
    itemSpecifics: {
      Brand: "Apple",
    },
    photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
    description: "Auto-generated description.",
    shipping: {},
    status: "ready",
    ...overrides,
  };
}

function createRecord(overrides = {}) {
  return {
    draftId: "draft-1",
    status: "ready",
    draft: createDraft(),
    validation: {
      valid: true,
      recommendedStatus: "ready",
      missingFields: [],
      missingAspectNames: [],
      warnings: [],
    },
    mediaAssetIds: [],
    createdAt: "2026-03-16T00:00:00.000Z",
    updatedAt: "2026-03-16T00:00:00.000Z",
    ...overrides,
  };
}

test("submit_listing_facts applies planner draftPatch and returns review state", async () => {
  let patchCalls = 0;
  let currentTitle = "";
  const updateService = {
    async update(args) {
      patchCalls += 1;
      currentTitle = args.patch.title || currentTitle;
      return {
        draftId: args.draftId,
        draft: createDraft({
          title: currentTitle || createDraft().title,
        }),
        status: "ready",
        changedFields: Object.keys(args.patch),
        mediaAssetIds: [],
      };
    },
  };
  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord();
      },
    },
    updateListingDraftService: updateService,
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft(),
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {};
      },
    },
    getListingDetailsService: {
      async get() {
        return {};
      },
    },
    publishListingService: {
      async publish() {
        return {};
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            title: currentTitle,
            price: null,
            description: "",
          }),
          validation: {
            valid: Boolean(currentTitle),
            recommendedStatus: currentTitle ? "ready" : "draft",
            missingFields: currentTitle ? [] : ["title"],
            missingAspectNames: [],
            warnings: [],
          },
          requiredAspectNames: [],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          traceId: "trace-1",
          output: {
            draftPatch: {
              title: "Apple iPhone 13 Pro Max 256GB Blue",
            },
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "Planner normalized spoken facts into a title.",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId,
          knownFacts: {
            title: currentTitle || null,
            categoryId: "9355",
            condition: "used_very_good",
            price: 552,
            description: currentTitle ? "Auto-generated description." : null,
            itemSpecificKeys: [],
            photoCount: 1,
          },
          validation: input.validation,
          requiredAspectNames: [],
          allowedConditionValues: ["used_very_good"],
          allowedNextTools: [],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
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
    internalActionRegistry: {
      get(toolName) {
        if (toolName !== "update_listing_draft") {
          return null;
        }
        return {
          async run(args, context) {
            return updateService.update(args, context);
          },
        };
      },
    },
  });

  const result = await service.submitListingFacts(
    {
      draftId: "draft-1",
      factsText: "iPhone 13 Pro Max, blue, 256 GB.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.ok(patchCalls >= 1);
  assert.equal(result.reviewReady, true);
  assert.equal(result.review.title, "Apple iPhone 13 Pro Max 256GB Blue");
  assert.equal(result.nextQuestion, null);
});

test("submit_listing_facts applies structured facts objects before planner follow-up", async () => {
  const appliedPatches = [];
  let persistedDraft = createDraft({
    title: "",
    categoryId: null,
    condition: null,
    price: null,
    description: "",
    itemSpecifics: {},
    status: "draft",
  });

  const updateService = {
    async update(args) {
      appliedPatches.push(args.patch);
      persistedDraft = {
        ...persistedDraft,
        ...args.patch,
        itemSpecifics: {
          ...(persistedDraft.itemSpecifics || {}),
          ...(args.patch.itemSpecifics || {}),
        },
      };
      return {
        draftId: args.draftId,
        draft: persistedDraft,
        status: "draft",
        changedFields: Object.keys(args.patch),
        mediaAssetIds: [],
      };
    },
  };

  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: persistedDraft.status || "draft",
          draft: persistedDraft,
          validation: null,
        });
      },
    },
    updateListingDraftService: updateService,
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["photos"],
          missingAspectNames: [],
          warnings: [],
          draft: persistedDraft,
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {};
      },
    },
    getListingDetailsService: {
      async get() {
        return {};
      },
    },
    publishListingService: {
      async publish() {
        return {};
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: persistedDraft,
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
          requiredAspectNames: [],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan(_input, _context, summary) {
        return {
          traceId: "trace-structured",
          output: {
            draftPatch: {},
            nextQuestion: "Please add at least one photo.",
            toolIntent: null,
            reasonSummary: "Structured facts were applied directly; only photos remain.",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId,
          knownFacts: {
            title: input.draft.title || null,
            categoryId: input.draft.categoryId || null,
            condition: input.draft.condition || null,
            price: typeof input.draft.price === "number" ? input.draft.price : null,
            description: input.draft.description || null,
            itemSpecificKeys: Object.keys(input.draft.itemSpecifics || {}),
            photoCount: Array.isArray(input.draft.photos) ? input.draft.photos.length : 0,
          },
          validation: input.validation,
          requiredAspectNames: [],
          allowedConditionValues: [
            "used_excellent",
            "used_very_good",
            "used_good",
            "used_fair",
            "for_parts",
            "open_box",
            "new",
          ],
          allowedNextTools: [],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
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
    internalActionRegistry: {
      get(toolName) {
        if (toolName !== "update_listing_draft") {
          return null;
        }
        return {
          async run(args, context) {
            return updateService.update(args, context);
          },
        };
      },
    },
  });

  const result = await service.submitListingFacts(
    {
      draftId: "draft-1",
      facts: {
        categoryId: "9355",
        condition: "USED_EXCELLENT",
        description: "Excellent condition, 256 GB, Space Black.",
        price: {
          value: 999,
          currency: "USD",
        },
        itemSpecifics: {
          Brand: "Apple",
          Storage: "256GB",
        },
      },
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(appliedPatches.length >= 1, true);
  assert.deepEqual(appliedPatches[0], {
    categoryId: "9355",
    condition: "used_excellent",
    description: "Excellent condition, 256 GB, Space Black.",
    price: 999,
    itemSpecifics: {
      Marque: "Apple",
      "Capacité de stockage": "256GB",
    },
  });
  assert.equal(result.draft.categoryId, "9355");
  assert.equal(result.draft.condition, "used_excellent");
  assert.equal(result.draft.price, 999);
  assert.equal(result.nextQuestion, "Please add at least one photo.");
});

test("start_or_continue_listing tolerates legacy LIKE_NEW conditions on existing drafts", async () => {
  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "draft",
          draft: createDraft({
            condition: "LIKE_NEW",
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            status: "draft",
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["price"],
            missingAspectNames: [],
            warnings: [],
          },
        });
      },
    },
    updateListingDraftService: {
      async update() {
        return {};
      },
    },
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-legacy",
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["price"],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            condition: "LIKE_NEW",
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            status: "draft",
          }),
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {};
      },
    },
    getListingDetailsService: {
      async get() {
        return {};
      },
    },
    publishListingService: {
      async publish() {
        return {};
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            condition: "LIKE_NEW",
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            status: "draft",
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["price"],
            missingAspectNames: [],
            warnings: [],
          },
          requiredAspectNames: [],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          traceId: "trace-legacy",
          output: {
            draftPatch: {},
            nextQuestion: "What price do you want to list it for?",
            toolIntent: null,
            reasonSummary: "Legacy condition was normalized for planning.",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: require("../server/agent/state-machine").createAgentStateMachine(),
    internalActionRegistry: {
      get() {
        return null;
      },
    },
  });

  const result = await service.startOrContinueListing(
    {
      draftId: "draft-legacy",
      intentText: "Continue this draft.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.draftId, "draft-1");
  assert.equal(result.nextQuestion, "What price do you want to list it for?");
});

test("request_publish_review returns a missing-field question when the draft is not ready", async () => {
  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "draft",
          draft: createDraft({
            photos: [],
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
        });
      },
    },
    updateListingDraftService: {
      async update() {
        return {};
      },
    },
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["photos"],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            photos: [],
          }),
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {};
      },
    },
    getListingDetailsService: {
      async get() {
        return {};
      },
    },
    publishListingService: {
      async publish() {
        return {};
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            photos: [],
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["photos"],
            missingAspectNames: [],
            warnings: [],
          },
          requiredAspectNames: [],
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          traceId: "trace-1",
          output: {
            draftPatch: {},
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId,
          knownFacts: {
            title: createDraft().title,
            categoryId: "9355",
            condition: "used_very_good",
            price: 552,
            description: createDraft().description,
            itemSpecificKeys: [],
            photoCount: 0,
          },
          validation: input.validation,
          requiredAspectNames: [],
          allowedConditionValues: ["used_very_good"],
          allowedNextTools: [],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
      buildDeterministicPlan() {
        return {
          draftPatch: {},
          nextQuestion: "Please add listing photos before publishing.",
          toolIntent: null,
          reasonSummary: "Missing photos.",
          doneForNow: false,
        };
      },
    },
    internalActionRegistry: {
      get() {
        return null;
      },
    },
  });

  const result = await service.requestPublishReview(
    {
      draftId: "draft-1",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.reviewReady, false);
  assert.equal(result.nextQuestion, "Please add listing photos before publishing.");
});

test("submit_listing_facts returns a consistent post-update draft snapshot", async () => {
  const persistedDraft = createDraft({
    title: "iPhone 15 Pro",
    condition: null,
    price: null,
    description: "",
    itemSpecifics: {},
    photos: [],
    status: "draft",
  });

  const updateService = {
    async update(args) {
      persistedDraft.title = args.patch.title || persistedDraft.title;
      persistedDraft.condition = args.patch.condition || persistedDraft.condition;
      persistedDraft.description =
        args.patch.description || persistedDraft.description;
      persistedDraft.itemSpecifics = {
        ...persistedDraft.itemSpecifics,
        ...(args.patch.itemSpecifics || {}),
      };
      return {
        draftId: args.draftId,
        draft: { ...persistedDraft },
        status: "draft",
        changedFields: Object.keys(args.patch),
        mediaAssetIds: [],
      };
    },
  };

  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          draftId: "draft-2",
          status: "draft",
          draft: { ...persistedDraft },
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["condition", "description", "price", "photos"],
            missingAspectNames: ["Marque", "Modèle", "Couleur"],
            warnings: [],
          },
        });
      },
    },
    updateListingDraftService: updateService,
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-2",
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["price", "photos"],
          missingAspectNames: [],
          warnings: [],
          draft: {
            ...persistedDraft,
            condition: "used_excellent",
            description: "Validated description.",
            itemSpecifics: {
              Marque: "Apple",
              Modèle: "iPhone 15 Pro",
              Couleur: "Silver",
            },
            status: "draft",
          },
        };
      },
    },
    getUserListingsService: {
      async list() {
        return {};
      },
    },
    getListingDetailsService: {
      async get() {
        return {};
      },
    },
    publishListingService: {
      async publish() {
        return {};
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: { ...persistedDraft },
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["condition", "description", "price", "photos"],
            missingAspectNames: ["Marque", "Modèle", "Couleur"],
            warnings: [],
          },
          requiredAspectNames: ["Marque", "Modèle", "Couleur"],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          traceId: "trace-2",
          output: {
            draftPatch: {
              title: "iPhone 15 Pro",
              condition: "used_excellent",
              description: "Validated description.",
              itemSpecifics: {
                Marque: "Apple",
                Modèle: "iPhone 15 Pro",
                Couleur: "Silver",
              },
            },
            nextQuestion: "What price would you like to set?",
            toolIntent: null,
            reasonSummary: "The remaining required field is price.",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId,
          knownFacts: {
            title: persistedDraft.title || null,
            categoryId: "9355",
            condition: persistedDraft.condition,
            price: persistedDraft.price,
            description: persistedDraft.description || null,
            itemSpecificKeys: Object.keys(persistedDraft.itemSpecifics || {}),
            photoCount: Array.isArray(persistedDraft.photos)
              ? persistedDraft.photos.length
              : 0,
          },
          validation: input.validation,
          requiredAspectNames: ["Marque", "Modèle", "Couleur"],
          allowedConditionValues: ["used_excellent"],
          allowedNextTools: [],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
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
    internalActionRegistry: {
      get(toolName) {
        if (toolName !== "update_listing_draft") {
          return null;
        }
        return {
          async run(args, context) {
            return updateService.update(args, context);
          },
        };
      },
    },
  });

  const result = await service.submitListingFacts(
    {
      draftId: "draft-2",
      factsText: "iPhone 15 Pro, silver, excellent condition.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.draft.condition, "used_excellent");
  assert.equal(result.review.condition, "used_excellent");
  assert.equal(result.review.description, "Validated description.");
  assert.deepEqual(result.validation.missingFields, ["price", "photos"]);
  assert.deepEqual(result.validation.missingAspectNames, []);
  assert.equal(result.nextQuestion, "What price would you like to set?");
});
