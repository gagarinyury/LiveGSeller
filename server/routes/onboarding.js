const express = require("express");
const { ZodError } = require("zod");
const { AppError, toErrorResponse } = require("../lib/app-error");

function createOnboardingRouter({
  onboardingService,
  resolveSellerSetupService,
  requireConnectedSession,
}) {
  const router = express.Router();

  router.use((req, res, next) => {
    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, private"
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });

  router.get("/status", async (req, res) => {
    try {
      const session = await requireConnectedSession(req, res);
      const status = await onboardingService.getStatus(session.sessionId);
      res.json(status);
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 502,
        code: "ONBOARDING_STATUS_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/defaults", async (req, res) => {
    try {
      const session = await requireConnectedSession(req, res);
      const payload = await onboardingService.getDefaults(session.sessionId);
      res.json({
        ok: true,
        ...payload,
      });
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 502,
        code: "ONBOARDING_DEFAULTS_FETCH_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.post("/defaults", async (req, res) => {
    try {
      const session = await requireConnectedSession(req, res);
      const payload = await onboardingService.saveDefaults(
        session.sessionId,
        req.body || {}
      );
      await resolveSellerSetupService.resolve(session.sessionId);
      const refreshedStatus = await onboardingService.getStatus(session.sessionId);
      res.status(201).json({
        ok: true,
        ...payload,
        ebayReadiness: refreshedStatus.ebayReadiness,
        resolvedSetup: refreshedStatus.resolvedSetup,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        const response = toErrorResponse(
          new AppError({
            status: 400,
            code: "INVALID_ONBOARDING_DEFAULTS",
            message: "Invalid seller onboarding defaults.",
            details: error.flatten(),
          })
        );
        res.status(response.status).json(response.body);
        return;
      }

      const response = toErrorResponse(error, {
        status: 502,
        code: "ONBOARDING_DEFAULTS_SAVE_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createOnboardingRouter,
};
