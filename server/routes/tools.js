const express = require("express");
const { ZodError } = require("zod");
const { AppError, toErrorResponse } = require("../lib/app-error");

function createToolsRouter({
  sellerContextService,
  connectivityService,
  listingDraftLifecycleService,
  mediaAssetsService,
  getUserListingsService,
  getListingDetailsService,
  reviseListingService,
  endListingService,
  deleteUnpublishedOfferService,
  estimateMarketPriceService,
  suggestEbayCategoryService,
  requiredItemSpecificsService,
  updateListingDraftService,
  validateListingDraftService,
  publishListingService,
  requireConnectedSession,
}) {
  const router = express.Router();

  function sendValidationError(res, toolName, error) {
    const response = toErrorResponse(
      new AppError({
        status: 400,
        code: "INVALID_TOOL_INPUT",
        message: `Invalid input for ${toolName}.`,
        details: error.flatten(),
      })
    );
    res.status(response.status).json(response.body);
  }

  async function getToolContext(req, res) {
    const session = await requireConnectedSession(req, res);
    const seller = await sellerContextService.resolve(session.sessionId);
    return {
      sessionId: session.sessionId,
      sellerKey: seller.sellerKey,
      seller,
    };
  }

  router.get("/ebay/connectivity", async (req, res) => {
    try {
      const session = await requireConnectedSession(req, res);
      const result = await connectivityService.check(session.sessionId);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_CONNECTIVITY_CHECK_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/create-listing-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await listingDraftLifecycleService.create(req.body || {}, context);
      res.status(201).json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "create_listing_draft", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "CREATE_LISTING_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/get-listing-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await listingDraftLifecycleService.get(req.query || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "get_listing_draft", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 404,
        code: "GET_LISTING_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/list-listing-drafts", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await listingDraftLifecycleService.list(req.query || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "list_listing_drafts", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "LIST_LISTING_DRAFTS_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/delete-listing-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await listingDraftLifecycleService.archive(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "delete_listing_draft", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "DELETE_LISTING_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/list-media-assets", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await mediaAssetsService.list(req.query || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "list_media_assets", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "LIST_MEDIA_ASSETS_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/attach-media-to-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await mediaAssetsService.attach(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "attach_media_to_draft", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "ATTACH_MEDIA_TO_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/remove-media-from-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await mediaAssetsService.remove(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "remove_media_from_draft", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 400,
        code: "REMOVE_MEDIA_FROM_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/get-user-listings", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await getUserListingsService.list(req.query || {}, {
        sessionId: context.sessionId,
      });
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "get_user_listings", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_LISTINGS_FETCH_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/get-listing-details", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await getListingDetailsService.get(req.query || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "get_listing_details", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 502,
        code: "GET_LISTING_DETAILS_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/estimate-market-price", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await estimateMarketPriceService.estimate(
        req.body || {},
        context
      );
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "estimate_market_price", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_MARKET_PRICE_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/suggest-ebay-category", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await suggestEbayCategoryService.suggest(
        req.body || {},
        context
      );
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "suggest_ebay_category", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_CATEGORY_SUGGESTION_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/get-required-item-specifics", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await requiredItemSpecificsService.getForCategory(
        req.body || {},
        context
      );
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "get_required_item_specifics", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_ITEM_SPECIFICS_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/update-listing-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await updateListingDraftService.update(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "update_listing_draft", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 400,
        code: "UPDATE_LISTING_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/validate-listing-draft", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await validateListingDraftService.validate(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "validate_listing_draft", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 400,
        code: "VALIDATE_LISTING_DRAFT_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/publish-listing", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await publishListingService.publish(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "publish_listing", error);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "PUBLISH_LISTING_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/revise-listing", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await reviseListingService.revise(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "revise_listing", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 502,
        code: "REVISE_LISTING_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/end-listing", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await endListingService.end(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "end_listing", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 502,
        code: "END_LISTING_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/delete-unpublished-offer", async (req, res) => {
    try {
      const context = await getToolContext(req, res);
      const result = await deleteUnpublishedOfferService.remove(req.body || {}, context);
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        sendValidationError(res, "delete_unpublished_offer", error);
        return;
      }
      const response = toErrorResponse(error, {
        status: 502,
        code: "DELETE_UNPUBLISHED_OFFER_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createToolsRouter,
};
