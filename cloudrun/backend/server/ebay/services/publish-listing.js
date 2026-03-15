const { setTimeout: delay } = require("node:timers/promises");
const { z } = require("zod");
const { AppError } = require("../../lib/app-error");
const { listingDraftSchema } = require("../../lib/listing-draft-schema");

const OFFER_CREATE_RETRY_DELAYS_MS = [0, 600, 1600];

const publishListingInputSchema = z.object({
  draftId: z.string().trim().min(1).optional(),
  draft: listingDraftSchema.optional(),
  confirmed: z.boolean().default(false),
});

function getErrorList(error) {
  const errors = error?.details?.response?.errors;
  return Array.isArray(errors) ? errors : [];
}

function getErrorMessage(error) {
  const errorList = getErrorList(error);
  if (errorList.length > 0 && typeof errorList[0]?.message === "string") {
    return errorList[0].message;
  }

  return error instanceof Error ? error.message : "Unknown eBay publish error";
}

function getErrorParameters(error) {
  return getErrorList(error).flatMap((entry) =>
    Array.isArray(entry?.parameters) ? entry.parameters : []
  );
}

function extractMissingAspectNames(error) {
  const message = getErrorMessage(error);
  const looksLikeMissingAspect = /item specific/i.test(message) && /missing/i.test(message);

  if (!looksLikeMissingAspect) {
    return [];
  }

  const missingAspectNames = [];
  for (const parameter of getErrorParameters(error)) {
    if (typeof parameter?.value !== "string") {
      continue;
    }

    const value = parameter.value.trim();
    if (
      value &&
      !missingAspectNames.includes(value) &&
      !/missing/i.test(value)
    ) {
      missingAspectNames.push(value);
    }
  }

  return missingAspectNames;
}

function shouldRetryOfferCreation(error) {
  return /could not be found or is not available in the system/i.test(
    getErrorMessage(error)
  );
}

function isExistingOfferError(error) {
  return /offer entity already exists/i.test(getErrorMessage(error));
}

function normalizePublishFailure(error, failureStage, extraDetails = {}) {
  const message = getErrorMessage(error);
  const missingAspectNames = extractMissingAspectNames(error);

  return new AppError({
    status: 502,
    code: "EBAY_PUBLISH_FAILED",
    message,
    details: {
      failureStage,
      missingAspectNames,
      ...extraDetails,
      ebay: error?.details || undefined,
    },
  });
}

function normalizePublishedListingId(payload) {
  if (typeof payload?.listingId === "string" && payload.listingId.trim().length > 0) {
    return payload.listingId;
  }

  if (Array.isArray(payload?.listingId) && typeof payload.listingId[0] === "string") {
    return payload.listingId[0];
  }

  return null;
}

function normalizeOffer(offerPayload) {
  return {
    offerId: String(offerPayload.offerId),
    status:
      typeof offerPayload.status === "string" && offerPayload.status.trim().length > 0
        ? offerPayload.status
        : "UNKNOWN",
  };
}

async function findExistingOfferBySku(
  ebayClient,
  accessToken,
  offerPayload,
  sellerSetup
) {
  const response = await ebayClient.getOffers(accessToken, {
    marketplaceId: offerPayload.marketplaceId,
    sku: offerPayload.sku,
    limit: 25,
    offset: 0,
    contentLanguage: sellerSetup.contentLanguage,
  });
  const offers = Array.isArray(response?.offers) ? response.offers : [];
  const matchingOffer = offers.find((offer) => offer?.sku === offerPayload.sku);
  return matchingOffer?.offerId ? normalizeOffer(matchingOffer) : null;
}

async function recreateUnpublishedOffer(
  ebayClient,
  accessToken,
  offerPayload,
  existingOffer,
  sellerSetup
) {
  await ebayClient.deleteOffer(accessToken, existingOffer.offerId, {
    contentLanguage: sellerSetup.contentLanguage,
  });
  const createdOffer = await ebayClient.createOffer(accessToken, offerPayload, {
    contentLanguage: sellerSetup.contentLanguage,
  });
  const createdOfferId = String(createdOffer?.offerId);
  const fetchedOffer = await ebayClient.getOffer(accessToken, createdOfferId, {
    contentLanguage: sellerSetup.contentLanguage,
  });
  return normalizeOffer({
    offerId: createdOfferId,
    status: fetchedOffer?.status,
  });
}

function createPublishListingService({
  onboardingService,
  listingDraftStore,
  validateListingDraftService,
  resolveSellerSetupService,
  mapListingDraftToEbayService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function publish(rawInput, context = {}) {
    const input = publishListingInputSchema.parse(rawInput);
    const sessionId = context.sessionId;

    if (!sessionId) {
      throw new AppError({
        status: 500,
        code: "SESSION_ID_REQUIRED",
        message: "publish_listing requires a bound seller session.",
      });
    }

    if (!input.confirmed) {
      throw new AppError({
        status: 400,
        code: "PUBLISH_CONFIRMATION_REQUIRED",
        message: "publish_listing requires explicit confirmed=true.",
      });
    }

    await onboardingService.requireDefaults(sessionId);
    let linkedDraftRecord = null;
    let sourceDraft = input.draft;
    if (input.draftId) {
      linkedDraftRecord = await listingDraftStore.getById(input.draftId);
      if (!linkedDraftRecord || linkedDraftRecord.sellerKey !== context.sellerKey) {
        throw new AppError({
          status: 404,
          code: "LISTING_DRAFT_NOT_FOUND",
          message: "Listing draft not found for publish.",
          details: {
            draftId: input.draftId,
          },
        });
      }
      sourceDraft = linkedDraftRecord.draft;
    }

    if (!sourceDraft) {
      throw new AppError({
        status: 400,
        code: "LISTING_DRAFT_REQUIRED",
        message: "publish_listing requires draftId or draft.",
      });
    }

    const validation = await validateListingDraftService.validate({
      draft: sourceDraft,
      requiredAspects: [],
    });

    if (!validation.valid) {
      throw new AppError({
        status: 400,
        code: "LISTING_DRAFT_INVALID",
        message: "Listing draft must validate before publish.",
        details: validation,
      });
    }

    const sellerSetup = await resolveSellerSetupService.resolve(sessionId);
    const { sku, inventoryItemPayload, offerPayload } =
      mapListingDraftToEbayService.map({
        draft: validation.draft,
        sellerSetup,
        existingSku: linkedDraftRecord?.sku || undefined,
      });
    const accessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);

    try {
      await ebayClient.createOrReplaceInventoryItem(
        accessToken,
        sku,
        inventoryItemPayload,
        {
          contentLanguage: sellerSetup.contentLanguage,
        }
      );
    } catch (error) {
      throw normalizePublishFailure(error, "inventory_item", {
        sku,
      });
    }

    let createdOffer = null;
    try {
      for (let attemptIndex = 0; attemptIndex < OFFER_CREATE_RETRY_DELAYS_MS.length; attemptIndex += 1) {
        const retryDelayMs = OFFER_CREATE_RETRY_DELAYS_MS[attemptIndex];
        if (retryDelayMs > 0) {
          await delay(retryDelayMs);
        }

        try {
          const createResponse = await ebayClient.createOffer(
            accessToken,
            offerPayload,
            {
              contentLanguage: sellerSetup.contentLanguage,
            }
          );
          const offerId = String(createResponse?.offerId);
          const fetchedOffer = await ebayClient.getOffer(accessToken, offerId, {
            contentLanguage: sellerSetup.contentLanguage,
          });
          createdOffer = normalizeOffer({
            offerId,
            status: fetchedOffer?.status,
          });
          break;
        } catch (error) {
          const retryable =
            shouldRetryOfferCreation(error) &&
            attemptIndex < OFFER_CREATE_RETRY_DELAYS_MS.length - 1;

          if (retryable) {
            continue;
          }

          if (isExistingOfferError(error)) {
            const existingOffer = await findExistingOfferBySku(
              ebayClient,
              accessToken,
              offerPayload,
              sellerSetup
            );

            if (!existingOffer) {
              throw error;
            }

            if (existingOffer.status !== "UNPUBLISHED") {
              throw new AppError({
                status: 409,
                code: "EXISTING_OFFER_NOT_REUSABLE",
                message:
                  "An existing offer for this SKU already exists and is not reusable for a fresh publish.",
                details: {
                  sku,
                  offerId: existingOffer.offerId,
                  offerStatus: existingOffer.status,
                },
              });
            }

            createdOffer = await recreateUnpublishedOffer(
              ebayClient,
              accessToken,
              offerPayload,
              existingOffer,
              sellerSetup
            );
            break;
          }

          throw error;
        }
      }
    } catch (error) {
      if (error instanceof AppError && error.code === "EXISTING_OFFER_NOT_REUSABLE") {
        throw error;
      }

      throw normalizePublishFailure(error, "offer", {
        sku,
        offerId: createdOffer?.offerId || null,
      });
    }

    if (!createdOffer?.offerId) {
      throw new AppError({
        status: 502,
        code: "EBAY_OFFER_CREATE_EMPTY",
        message: "eBay did not return an offerId after offer creation.",
        details: {
          sku,
        },
      });
    }

    try {
      const publishResponse = await ebayClient.publishOffer(
        accessToken,
        createdOffer.offerId,
        {
          contentLanguage: sellerSetup.contentLanguage,
        }
      );
      const listingId = normalizePublishedListingId(publishResponse);

      if (linkedDraftRecord) {
        await listingDraftStore.update(
          linkedDraftRecord.draftId,
          context.sellerKey,
          () => ({
            draft: {
              ...validation.draft,
              status: "published",
            },
            status: "published",
            validation: {
              valid: validation.valid,
              recommendedStatus: validation.recommendedStatus,
              missingFields: validation.missingFields,
              missingAspectNames: validation.missingAspectNames,
              warnings: validation.warnings,
            },
            sku,
            offerId: createdOffer.offerId,
            listingId,
            publishedAt: new Date().toISOString(),
          })
        );
      }

      return {
        draftId: linkedDraftRecord?.draftId || input.draftId || null,
        sku,
        offerId: createdOffer.offerId,
        offerStatus: createdOffer.status,
        listingId,
        published: true,
        inventoryItemPayload,
        offerPayload,
      };
    } catch (error) {
      throw normalizePublishFailure(error, "publish", {
        sku,
        offerId: createdOffer.offerId,
        offerStatus: createdOffer.status,
      });
    }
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
