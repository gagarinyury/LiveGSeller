const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { listingDraftSchema } = require("../../lib/listing-draft-schema");

const publishListingInputSchema = z.object({
  draft: listingDraftSchema,
  confirmed: z.boolean().default(false),
});

function createPublishListingService({
  onboardingService,
  validateListingDraftService,
}) {
  async function publish(rawInput, context = {}) {
    const input = publishListingInputSchema.parse(rawInput);
    await onboardingService.requireDefaults(context.sessionId);
    const validation = await validateListingDraftService.validate({
      draft: input.draft,
      requiredAspects: [],
    });

    if (!input.confirmed) {
      throw new AppError({
        status: 400,
        code: "PUBLISH_CONFIRMATION_REQUIRED",
        message: "publish_listing requires explicit confirmed=true.",
        details: {
          validation,
        },
      });
    }

    if (!validation.valid) {
      throw new AppError({
        status: 400,
        code: "LISTING_DRAFT_INVALID",
        message: "Listing draft must validate before publish.",
        details: validation,
      });
    }

    throw new AppError({
      status: 501,
      code: "PUBLISH_LISTING_NOT_IMPLEMENTED",
      message:
        "publish_listing is scaffolded, but the Inventory API offer creation and publish flow is not implemented yet.",
      details: {
        nextStep:
          "Add inventory item payload mapping, business policy resolution, offer creation, and publish offer flow.",
      },
    });
  }

  return {
    publish,
    publishListingInputSchema,
  };
}

module.exports = {
  createPublishListingService,
  publishListingInputSchema,
};
