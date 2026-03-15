const { z } = require("zod");

const shippingModeSchema = z.enum(["free", "flat", "calculated"]);
const returnShippingPayerSchema = z.enum(["buyer", "seller"]);

const merchantLocationSchema = z.object({
  locationKey: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(80),
  addressLine1: z.string().trim().min(1).max(128),
  city: z.string().trim().min(1).max(128),
  stateOrProvince: z.string().trim().min(1).max(128),
  postalCode: z.string().trim().min(1).max(16),
  countryCode: z.string().trim().min(2).max(2),
});

const shippingDefaultsSchema = z
  .object({
    mode: shippingModeSchema,
    serviceCode: z.string().trim().min(1).max(64).optional(),
    flatCost: z.number().nonnegative().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "flat" && value.flatCost === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Flat shipping requires flatCost.",
        path: ["flatCost"],
      });
    }
  });

const internationalShippingSchema = z
  .object({
    enabled: z.boolean(),
    mode: shippingModeSchema.optional(),
    serviceCode: z.string().trim().min(1).max(64).optional(),
    flatCost: z.number().nonnegative().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.enabled) {
      return;
    }

    if (!value.mode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "International shipping mode is required when enabled.",
        path: ["mode"],
      });
    }

    if (value.mode === "flat" && value.flatCost === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Flat international shipping requires flatCost.",
        path: ["flatCost"],
      });
    }
  });

const returnsDefaultsSchema = z
  .object({
    accepted: z.boolean(),
    returnWindowDays: z.number().int().positive().max(30).optional(),
    returnShippingPayer: returnShippingPayerSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.accepted) {
      return;
    }

    if (value.returnWindowDays === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Return window is required when returns are accepted.",
        path: ["returnWindowDays"],
      });
    }

    if (!value.returnShippingPayer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Return shipping payer is required when returns are accepted.",
        path: ["returnShippingPayer"],
      });
    }
  });

const paymentDefaultsSchema = z.object({
  immediatePayRequired: z.boolean(),
});

const sellerOnboardingDefaultsSchema = z.object({
  marketplaceId: z.string().trim().min(1).max(32),
  merchantLocation: merchantLocationSchema,
  handlingTimeDays: z.number().int().positive().max(30),
  domesticShipping: shippingDefaultsSchema,
  internationalShipping: internationalShippingSchema,
  returns: returnsDefaultsSchema,
  payment: paymentDefaultsSchema,
});

const defaultOnboardingFormValues = {
  marketplaceId: "EBAY_US",
  merchantLocation: {
    locationKey: "",
    name: "",
    addressLine1: "",
    city: "",
    stateOrProvince: "",
    postalCode: "",
    countryCode: "US",
  },
  handlingTimeDays: 3,
  domesticShipping: {
    mode: "free",
    serviceCode: "",
    flatCost: undefined,
  },
  internationalShipping: {
    enabled: false,
    mode: undefined,
    serviceCode: "",
    flatCost: undefined,
  },
  returns: {
    accepted: true,
    returnWindowDays: 30,
    returnShippingPayer: "buyer",
  },
  payment: {
    immediatePayRequired: true,
  },
};

module.exports = {
  defaultOnboardingFormValues,
  sellerOnboardingDefaultsSchema,
};
