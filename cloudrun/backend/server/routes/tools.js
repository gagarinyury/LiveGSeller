const express = require("express");
const { ZodError } = require("zod");
const { AppError, toErrorResponse } = require("../lib/app-error");

function createToolsRouter({
  connectivityService,
  estimateMarketPriceService,
  requireConnectedSession,
}) {
  const router = express.Router();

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
        const response = toErrorResponse(
          new AppError({
            status: 400,
            code: "INVALID_TOOL_INPUT",
            message: "Invalid input for estimate_market_price.",
            details: error.flatten(),
          })
        );
        res.status(response.status).json(response.body);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "EBAY_MARKET_PRICE_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createToolsRouter,
};
