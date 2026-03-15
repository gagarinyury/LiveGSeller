const express = require("express");
const { ZodError } = require("zod");
const { AppError, toErrorResponse } = require("../lib/app-error");

function createToolsRouter({
  connectivityService,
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

  router.post("/estimate-market-price", async (req, res) => {
    try {
      await requireConnectedSession(req, res);
      const result = await estimateMarketPriceService.estimate(req.body || {});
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
      await requireConnectedSession(req, res);
      const result = await suggestEbayCategoryService.suggest(req.body || {});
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
      await requireConnectedSession(req, res);
      const result = await requiredItemSpecificsService.getForCategory(
        req.body || {}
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
      await requireConnectedSession(req, res);
      const result = await updateListingDraftService.update(req.body || {});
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
      await requireConnectedSession(req, res);
      const result = await validateListingDraftService.validate(req.body || {});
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
      const session = await requireConnectedSession(req, res);
      const result = await publishListingService.publish(req.body || {}, {
        sessionId: session.sessionId,
      });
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

  return router;
}

module.exports = {
  createToolsRouter,
};
