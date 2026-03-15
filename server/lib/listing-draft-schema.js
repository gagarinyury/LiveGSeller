const { z } = require("zod");

const itemSpecificValueSchema = z.union([z.string(), z.number(), z.boolean()]);
const draftStatusSchema = z.enum(["draft", "ready", "published", "archived"]);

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
  status: draftStatusSchema.default("draft"),
});

const listingDraftPatchSchema = z.object({
  itemType: z.string().nullable().optional(),
  title: z.string().optional(),
  condition: z.string().nullable().optional(),
  price: z.number().nonnegative().nullable().optional(),
  quantity: z.number().int().positive().optional(),
  categoryId: z.string().nullable().optional(),
  itemSpecifics: z.record(z.string(), itemSpecificValueSchema).optional(),
  photos: z.array(z.string().url()).optional(),
  description: z.string().optional(),
  shipping: z.record(z.string(), z.unknown()).optional(),
  status: draftStatusSchema.optional(),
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
  itemSpecificValueSchema,
  draftStatusSchema,
  listingDraftSchema,
  listingDraftPatchSchema,
};
