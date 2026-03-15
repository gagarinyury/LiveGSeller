const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createValidateListingDraftService,
} = require("../server/ebay/services/validate-listing-draft");
const {
  createUpdateListingDraftService,
} = require("../server/ebay/services/update-listing-draft");
const { emptyListingDraft } = require("../server/lib/listing-draft-schema");

function createCompleteDraft(overrides = {}) {
  return {
    itemType: "console",
    title: "Nintendo Switch OLED bundle console",
    condition: "used_good",
    price: 249.99,
    quantity: 1,
    categoryId: "139971",
    itemSpecifics: {
      Brand: "Nintendo",
      Model: "Switch OLED",
    },
    photos: [
      "https://cdn.example.com/media/listing-photos/photo-1.jpg",
      "https://cdn.example.com/media/listing-photos/photo-2.jpg",
      "https://cdn.example.com/media/listing-photos/photo-3.jpg",
    ],
    description: "Clean console with dock, charger and Joy-Cons.",
    shipping: {
      profile: "default",
    },
    status: "draft",
    ...overrides,
  };
}

test("validateListingDraft marks an incomplete draft as invalid with concrete missing fields", async () => {
  const service = createValidateListingDraftService();

  const result = await service.validate({
    draft: emptyListingDraft,
    requiredAspects: ["Brand", "Storage Capacity"],
  });

  assert.equal(result.valid, false);
  assert.equal(result.recommendedStatus, "draft");
  assert.deepEqual(result.missingFields, [
    "title",
    "categoryId",
    "condition",
    "price",
    "description",
    "photos",
  ]);
  assert.deepEqual(result.missingAspectNames, ["Brand", "Storage Capacity"]);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.draft.status, "draft");
});

test("validateListingDraft accepts numeric and boolean item specifics and emits quality warnings", async () => {
  const service = createValidateListingDraftService();

  const result = await service.validate({
    draft: createCompleteDraft({
      title: "Short title",
      itemSpecifics: {
        Brand: "Apple",
        Storage: 128,
        FaceId: true,
      },
      photos: [
        "https://cdn.example.com/media/listing-photos/photo-1.jpg",
        "https://cdn.example.com/media/listing-photos/photo-2.jpg",
      ],
    }),
    requiredAspects: ["Brand", "Storage", "FaceId"],
  });

  assert.equal(result.valid, true);
  assert.equal(result.recommendedStatus, "ready");
  assert.deepEqual(result.missingFields, []);
  assert.deepEqual(result.missingAspectNames, []);
  assert.deepEqual(result.warnings, [
    "Title is very short and may underperform on eBay.",
    "Listing has fewer than 3 photos.",
  ]);
  assert.equal(result.draft.status, "ready");
});

test("validateListingDraft keeps published status when the draft is otherwise valid", async () => {
  const service = createValidateListingDraftService();

  const result = await service.validate({
    draft: createCompleteDraft({
      status: "published",
    }),
    requiredAspects: ["Brand"],
  });

  assert.equal(result.valid, true);
  assert.equal(result.recommendedStatus, "ready");
  assert.equal(result.draft.status, "published");
});

test("updateListingDraft deep merges nested fields and returns sorted changed field names", async () => {
  const service = createUpdateListingDraftService();

  const result = await service.update({
    draft: createCompleteDraft({
      itemSpecifics: {
        Brand: "Nintendo",
        Color: "White",
      },
      shipping: {
        service: "USPS_PRIORITY",
        handlingDays: 2,
      },
    }),
    patch: {
      title: "Nintendo Switch OLED Mario bundle",
      price: 279.5,
      itemSpecifics: {
        Storage: "64 GB",
      },
      shipping: {
        handlingDays: 1,
      },
    },
  });

  assert.equal(result.draft.title, "Nintendo Switch OLED Mario bundle");
  assert.equal(result.draft.price, 279.5);
  assert.deepEqual(result.draft.itemSpecifics, {
    Brand: "Nintendo",
    Color: "White",
    Storage: "64 GB",
  });
  assert.deepEqual(result.draft.shipping, {
    service: "USPS_PRIORITY",
    handlingDays: 1,
  });
  assert.deepEqual(result.changedFields, [
    "itemSpecifics",
    "price",
    "shipping",
    "title",
  ]);
});

test("updateListingDraft replaces photos only when a new photos array is supplied", async () => {
  const service = createUpdateListingDraftService();
  const draft = createCompleteDraft({
    photos: [
      "https://cdn.example.com/media/listing-photos/original-1.jpg",
      "https://cdn.example.com/media/listing-photos/original-2.jpg",
    ],
  });

  const withoutPhotosPatch = await service.update({
    draft,
    patch: {
      description: "Updated description without touching photos.",
    },
  });

  assert.deepEqual(withoutPhotosPatch.draft.photos, draft.photos);

  const withPhotosPatch = await service.update({
    draft,
    patch: {
      photos: [
        "https://cdn.example.com/media/listing-photos/new-1.jpg",
      ],
    },
  });

  assert.deepEqual(withPhotosPatch.draft.photos, [
    "https://cdn.example.com/media/listing-photos/new-1.jpg",
  ]);
});
