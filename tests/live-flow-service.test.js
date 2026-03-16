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

test("submit_listing_facts normalizes underscore item specific keys from planner patches into marketplace labels", async () => {
  let updatedDraft = null;
  const updateService = {
    async update(args) {
      updatedDraft = args.patch;
      return {
        draftId: "draft-1",
        draft: createDraft({
          title: "Apple iPhone 15 Pro Max",
          categoryId: "9355",
          photos: ["https://example.com/photo.jpg"],
          itemSpecifics: args.patch.itemSpecifics,
        }),
        status: "draft",
        validation: {
          valid: false,
          recommendedStatus: "draft",
          missingFields: [],
          missingAspectNames: ["Condition"],
          warnings: [],
        },
      };
    },
  };
  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          draftId: "draft-1",
          status: "draft",
          draft: createDraft({
            title: "Apple iPhone 15 Pro Max",
            categoryId: "9355",
            photos: ["https://example.com/photo.jpg"],
          }),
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
          missingFields: [],
          missingAspectNames: ["Condition"],
          warnings: [],
          draft: createDraft({
            title: "Apple iPhone 15 Pro Max",
            categoryId: "9355",
            photos: ["https://example.com/photo.jpg"],
            itemSpecifics: updatedDraft?.itemSpecifics || {},
          }),
        };
      },
    },
    getUserListingsService: { async list() { return {}; } },
    getListingDetailsService: { async get() { return {}; } },
    publishListingService: { async publish() { throw new Error("unused"); } },
    reviseListingService: { async revise() { throw new Error("unused"); } },
    endListingService: { async end() { throw new Error("unused"); } },
    agentContextBuilder: {
      async build() {
        return {
          draftId: "draft-1",
          draft: createDraft({
            title: "Apple iPhone 15 Pro Max",
            categoryId: "9355",
            photos: ["https://example.com/photo.jpg"],
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: [],
            missingAspectNames: ["Condition"],
            warnings: [],
          },
          requiredAspectNames: ["Capacité de stockage"],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          output: {
            draftPatch: {
              itemSpecifics: {
                Capacité_de_stockage: "256 GB",
              },
            },
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "updated",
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
            title: "Apple iPhone 15 Pro Max",
            categoryId: "9355",
            condition: null,
            price: 500,
            description: "desc",
            itemSpecificKeys: [],
            photoCount: 1,
          },
          validation: input.validation,
          requiredAspectNames: ["Capacité de stockage"],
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
          nextQuestion: null,
          toolIntent: null,
          reasonSummary: "updated",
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

  await service.submitListingFacts(
    {
      draftId: "draft-1",
      factsText: "Storage capacity 256 GB.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(updatedDraft.itemSpecifics["Capacité de stockage"], "256 GB");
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

test("submit_listing_facts auto-completes category before review when the draft title is known", async () => {
  const internalActions = [];
  let persistedDraft = createDraft({
    title: "Apple iPhone 15 Pro Max",
    categoryId: null,
    condition: "used_excellent",
    price: 500,
    description: "Apple iPhone 15 Pro Max in excellent used condition.",
    itemSpecifics: {
      Marque: "Apple",
      Modèle: "Apple iPhone 15 Pro Max",
      Couleur: "Silver",
      "Capacité de stockage": "256 Go",
    },
    photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
    status: "draft",
  });

  const updateService = {
    async update(args) {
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
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: {
            ...persistedDraft,
            status: "ready",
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
      async build() {
        return {
          draftId: "draft-1",
          draft: persistedDraft,
          validation: {
            valid: Boolean(persistedDraft.categoryId),
            recommendedStatus: persistedDraft.categoryId ? "ready" : "draft",
            missingFields: persistedDraft.categoryId ? [] : ["categoryId"],
            missingAspectNames: [],
            warnings: [],
          },
          requiredAspectNames: persistedDraft.categoryId
            ? ["Marque", "Modèle", "Couleur", "Capacité de stockage"]
            : [],
          recentPricingResult: null,
          recentCategoryResult: null,
        };
      },
    },
    agentPlanner: {
      async plan() {
        return {
          traceId: "trace-auto-category",
          output: {
            draftPatch: {},
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "Automatic category completion made the draft ready.",
            doneForNow: true,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId,
          knownFacts: {
            title: persistedDraft.title,
            categoryId: persistedDraft.categoryId,
            condition: persistedDraft.condition,
            price: persistedDraft.price,
            description: persistedDraft.description,
            itemSpecificKeys: Object.keys(persistedDraft.itemSpecifics || {}),
            photoCount: 1,
          },
          validation: input.validation,
          requiredAspectNames: input.requiredAspectNames || [],
          allowedConditionValues: ["used_excellent"],
          allowedNextTools: [
            "suggest_ebay_category",
            "get_required_item_specifics",
            "validate_listing_draft",
          ],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
      buildDeterministicPlan() {
        return {
          draftPatch: {},
          nextQuestion: null,
          toolIntent: null,
          reasonSummary: "fallback",
          doneForNow: true,
        };
      },
    },
    internalActionRegistry: {
      get(toolName) {
        if (toolName === "suggest_ebay_category") {
          return {
            async run() {
              internalActions.push(toolName);
              return {
                bestSuggestion: {
                  categoryId: "43304",
                },
                suggestions: [
                  {
                    categoryId: "43304",
                    categoryName: "Téléphones mobiles: pièces",
                  },
                  {
                    categoryId: "9355",
                    categoryName: "Téléphones mobiles",
                  },
                ],
              };
            },
          };
        }
        if (toolName === "update_listing_draft") {
          return {
            async run(args, context) {
              internalActions.push(toolName);
              return updateService.update(args, context);
            },
          };
        }
        if (toolName === "get_required_item_specifics") {
          return {
            async run() {
              internalActions.push(toolName);
              return {
                requiredAspects: [
                  { name: "Marque" },
                  { name: "Modèle" },
                ],
              };
            },
          };
        }
        return null;
      },
    },
  });

  const result = await service.submitListingFacts(
    {
      draftId: "draft-1",
      factsText: "Apple iPhone 15 Pro Max excellent condition",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.reviewReady, true);
  assert.equal(result.review.categoryId, "9355");
  assert.deepEqual(internalActions, [
    "suggest_ebay_category",
    "update_listing_draft",
    "get_required_item_specifics",
  ]);
});

test("apply_listing_edit on a published draft stages a revise confirmation through the public flow", async () => {
  let pendingAction = null;
  let revised = false;
  const updateListingDraftService = {
    async update(args) {
      return {
        draftId: args.draftId,
        draft: createDraft({
          status: "published",
          price: args.patch.price || 515,
        }),
        status: "published",
        changedFields: Object.keys(args.patch),
        mediaAssetIds: [],
      };
    },
  };

  const service = createLiveFlowService({
    listingDraftStore: {
      async getById() {
        return {
          draftId: "draft-1",
          sellerKey: "seller-1",
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
            price: 500,
          }),
          pendingAction,
        };
      },
      async update(_draftId, _sellerKey, updater) {
        const next = updater({
          draftId: "draft-1",
          sellerKey: "seller-1",
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
            price: 500,
          }),
          pendingAction,
        });
        pendingAction = next.pendingAction || null;
        return {
          draftId: "draft-1",
          sellerKey: "seller-1",
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
            price: 515,
          }),
          pendingAction,
        };
      },
    },
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
            price: 500,
          }),
        });
      },
    },
    updateListingDraftService,
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            status: "published",
            price: 515,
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
        throw new Error("publish should not be used for revise flow");
      },
    },
    reviseListingService: {
      async revise(args) {
        revised = true;
        assert.equal(args.offerId, "offer-1");
        assert.equal(args.draftId, "draft-1");
        assert.equal(args.confirmed, true);
        return {
          revised: true,
          offerId: "offer-1",
          listingId: "listing-1",
          status: "PUBLISHED",
          draft: createDraft({
            status: "published",
            price: 515,
          }),
        };
      },
    },
    endListingService: {
      async end() {
        throw new Error("end should not be used for revise flow");
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            status: "published",
            price: 500,
          }),
          validation: {
            valid: true,
            recommendedStatus: "ready",
            missingFields: [],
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
          output: {
            draftPatch: {
              price: 515,
            },
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "Updated the price.",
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
            title: "Apple iPhone 13 Pro Max 256GB Blue",
            categoryId: "9355",
            condition: "used_very_good",
            price: 500,
            description: "Auto-generated description.",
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
          nextQuestion: null,
          toolIntent: null,
          reasonSummary: "ready",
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
            return updateListingDraftService.update(args, context);
          },
        };
      },
    },
  });

  const result = await service.applyListingEdit(
    {
      draftId: "draft-1",
      editText: "Change the price to 515 euros.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.nextQuestion, "Do you want me to apply this change to the live listing now?");
  assert.equal(pendingAction?.type, "revise_listing");

  const confirmResult = await service.confirmPublishListing(
    {
      draftId: "draft-1",
      confirmed: true,
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(revised, true);
  assert.equal(confirmResult.revised, true);
  assert.equal(pendingAction, null);
});

test("apply_listing_edit on a published draft can stage an end confirmation through the public flow", async () => {
  let pendingAction = null;
  let ended = false;
  let recordStatus = "published";
  let draftStatus = "published";

  const listingDraftStore = {
    async getById() {
      return {
        draftId: "draft-1",
        sellerKey: "seller-1",
        status: recordStatus,
        offerId: "offer-1",
        draft: createDraft({
          status: draftStatus,
        }),
        pendingAction,
      };
    },
    async update(_draftId, _sellerKey, updater) {
      const next = updater({
        draftId: "draft-1",
        sellerKey: "seller-1",
        status: recordStatus,
        offerId: "offer-1",
        draft: createDraft({
          status: draftStatus,
        }),
        pendingAction,
      });
      pendingAction = next.pendingAction || null;
      recordStatus = next.status || recordStatus;
      draftStatus = next.draft?.status || draftStatus;
      return {
        draftId: "draft-1",
        sellerKey: "seller-1",
        status: recordStatus,
        offerId: "offer-1",
        draft: createDraft({
          status: draftStatus,
        }),
        pendingAction,
      };
    },
  };

  const service = createLiveFlowService({
    listingDraftStore,
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
          }),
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
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            status: "published",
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
        throw new Error("publish should not be used for end flow");
      },
    },
    reviseListingService: {
      async revise() {
        throw new Error("revise should not be used for end flow");
      },
    },
    endListingService: {
      async end(args) {
        ended = true;
        assert.equal(args.offerId, "offer-1");
        assert.equal(args.confirmed, true);
        return {
          withdrawn: true,
          offerId: "offer-1",
          listingId: "listing-1",
          sku: "sku-1",
          status: "ENDED",
        };
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            status: "published",
          }),
          validation: {
            valid: true,
            recommendedStatus: "ready",
            missingFields: [],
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
          output: {
            draftPatch: {},
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "ready",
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
            title: "Apple iPhone 13 Pro Max 256GB Blue",
            categoryId: "9355",
            condition: "used_very_good",
            price: 552,
            description: "Auto-generated description.",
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
          nextQuestion: null,
          toolIntent: null,
          reasonSummary: "ready",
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

  const result = await service.applyListingEdit(
    {
      draftId: "draft-1",
      editText: "End this listing now.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.nextQuestion, "Do you want me to end this listing now?");
  assert.equal(pendingAction?.type, "end_listing");

  const confirmResult = await service.confirmPublishListing(
    {
      draftId: "draft-1",
      confirmed: true,
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(ended, true);
  assert.equal(confirmResult.withdrawn, true);
  assert.equal(pendingAction, null);
  assert.equal(recordStatus, "ended");
  assert.equal(draftStatus, "ended");
});

test("confirmPublishListing requires a staged action for published listings", async () => {
  const service = createLiveFlowService({
    listingDraftStore: {
      async getById() {
        return {
          draftId: "draft-1",
          sellerKey: "seller-1",
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
          }),
          pendingAction: null,
        };
      },
      async update() {
        throw new Error("update should not be called");
      },
    },
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "published",
          offerId: "offer-1",
          draft: createDraft({
            status: "published",
          }),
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
          valid: true,
          recommendedStatus: "ready",
          missingFields: [],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            status: "published",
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
        throw new Error("publish should not be used");
      },
    },
    reviseListingService: {
      async revise() {
        throw new Error("revise should not be used");
      },
    },
    endListingService: {
      async end() {
        throw new Error("end should not be used");
      },
    },
    agentContextBuilder: {
      async build(input) {
        return {
          draftId: input.draftId,
          draft: createDraft({
            status: "published",
          }),
          validation: {
            valid: true,
            recommendedStatus: "ready",
            missingFields: [],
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
          output: {
            draftPatch: {},
            nextQuestion: null,
            toolIntent: null,
            reasonSummary: "ready",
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
            title: "Apple iPhone 13 Pro Max 256GB Blue",
            categoryId: "9355",
            condition: "used_very_good",
            price: 552,
            description: "Auto-generated description.",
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
          nextQuestion: null,
          toolIntent: null,
          reasonSummary: "ready",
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

  await assert.rejects(
    () =>
      service.confirmPublishListing(
        {
          draftId: "draft-1",
          confirmed: true,
        },
        {
          sessionId: "session-1",
          sellerKey: "seller-1",
        }
      ),
    (error) => {
      assert.equal(error.code, "PENDING_ACTION_REQUIRED");
      return true;
    }
  );
});

test("start_or_continue_listing does not auto-suggest category from generic bootstrap intent text", async () => {
  const internalActions = [];
  const service = createLiveFlowService({
    listingDraftLifecycleService: {
      async get() {
        return createRecord({
          status: "draft",
          draft: createDraft({
            title: "",
            categoryId: null,
            description: "",
            photos: [],
            status: "draft",
          }),
          validation: null,
        });
      },
    },
    updateListingDraftService: {
      async update(args) {
        return {
          draftId: args.draftId,
          draft: createDraft({
            title: "",
            categoryId: args.patch.categoryId || null,
            description: "",
            photos: [],
            status: "draft",
          }),
          status: "draft",
          changedFields: Object.keys(args.patch),
          mediaAssetIds: [],
        };
      },
    },
    validateListingDraftService: {
      async validate() {
        return {
          draftId: "draft-1",
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["title"],
          missingAspectNames: [],
          warnings: [],
          draft: createDraft({
            title: "",
            categoryId: null,
            description: "",
            photos: [],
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
          draftId: input.draftId || "draft-1",
          draft: createDraft({
            title: "",
            categoryId: null,
            description: "",
            photos: [],
            status: "draft",
          }),
          validation: {
            valid: false,
            recommendedStatus: "draft",
            missingFields: ["title"],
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
          output: {
            draftPatch: {},
            nextQuestion: "What title should I use for this listing?",
            toolIntent: null,
            reasonSummary: "Need a concrete title before category suggestion.",
            doneForNow: false,
          },
        };
      },
    },
    agentStateMachine: {
      summarize(input) {
        return {
          draftId: input.draftId || "draft-1",
          knownFacts: {
            title: null,
            categoryId: null,
            condition: null,
            price: null,
            description: null,
            itemSpecificKeys: [],
            photoCount: 0,
          },
          validation: input.validation,
          requiredAspectNames: [],
          allowedConditionValues: ["used_excellent"],
          allowedNextTools: ["suggest_ebay_category", "validate_listing_draft"],
          sellerReadiness: {
            connected: true,
            completed: true,
          },
        };
      },
      buildDeterministicPlan() {
        return {
          draftPatch: {},
          nextQuestion: "What title should I use for this listing?",
          toolIntent: null,
          reasonSummary: "Need title",
          doneForNow: false,
        };
      },
    },
    internalActionRegistry: {
      get(toolName) {
        if (toolName === "create_listing_draft") {
          return {
            async run() {
              internalActions.push(toolName);
              return { draftId: "draft-1" };
            },
          };
        }
        if (toolName === "suggest_ebay_category") {
          return {
            async run() {
              internalActions.push(toolName);
              return {
                bestSuggestion: {
                  categoryId: "268",
                },
              };
            },
          };
        }
        return null;
      },
    },
  });

  const result = await service.startOrContinueListing(
    {
      intentText: "Start a new listing.",
    },
    {
      sessionId: "session-1",
      sellerKey: "seller-1",
    }
  );

  assert.equal(result.review.categoryId, null);
  assert.deepEqual(internalActions, ["create_listing_draft"]);
});
