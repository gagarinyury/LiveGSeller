const { z } = require("zod");

const itemSpecificValueSchema = z.union([z.string(), z.number(), z.boolean()]);

const listingDraftSchema = z.object({
  itemType: z.string().nullable(),
  title: z.string().default(""),
  condition: z.string().nullable(),
  price: z.number().nonnegative().nullable(),
  quantity: z.number().int().positive().default(1),
  categoryId: z.string().nullable(),
  itemSpecifics: z.record(z.string(), itemSpecificValueSchema),
  photos: z.array(z.string().url()),
  description: z.string().default(""),
  shipping: z.record(z.string(), z.unknown()),
  status: z.enum(["draft", "ready", "published"]).default("draft"),
});

const emptyListingDraft = {
  itemType: null,
  title: "",
  condition: null,
  price: null,
  quantity: 1,
  categoryId: null,
  itemSpecifics: {},
  photos: [],
  description: "",
  shipping: {},
  status: "draft",
};

module.exports = {
  emptyListingDraft,
  listingDraftSchema,
};
