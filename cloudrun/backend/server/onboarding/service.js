const { AppError } = require("../lib/app-error");
const {
  sellerOnboardingDefaultsSchema,
} = require("../lib/onboarding-schema");

function buildMissingWarning(label) {
  return `Missing ${label} in the connected eBay seller account.`;
}

function pickLooseLocationMatch(defaults, locations) {
  const enabledLocations = locations.filter(
    (location) => location?.merchantLocationStatus !== "DISABLED"
  );

  if (defaults?.merchantLocation?.locationKey) {
    return (
      enabledLocations.find(
        (location) =>
          location?.merchantLocationKey === defaults.merchantLocation.locationKey
      ) || null
    );
  }

  return enabledLocations[0] || null;
}

function createOnboardingService({
  config,
  onboardingStore,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function getReadiness(sessionId, defaults = null) {
    const sellerAccessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);
    const marketplaceId = defaults?.marketplaceId || config.ebay.marketplaceId;

    const [locations, paymentPolicies, returnPolicies, fulfillmentPolicies] =
      await Promise.all([
        ebayClient.getInventoryLocations(sellerAccessToken),
        ebayClient.getPaymentPolicies(sellerAccessToken, marketplaceId),
        ebayClient.getReturnPolicies(sellerAccessToken, marketplaceId),
        ebayClient.getFulfillmentPolicies(sellerAccessToken, marketplaceId),
      ]);

    const locationList = Array.isArray(locations?.locations)
      ? locations.locations
      : [];
    const paymentPolicyList = Array.isArray(paymentPolicies?.paymentPolicies)
      ? paymentPolicies.paymentPolicies
      : [];
    const returnPolicyList = Array.isArray(returnPolicies?.returnPolicies)
      ? returnPolicies.returnPolicies
      : [];
    const fulfillmentPolicyList = Array.isArray(
      fulfillmentPolicies?.fulfillmentPolicies
    )
      ? fulfillmentPolicies.fulfillmentPolicies
      : [];

    const matchedLocation = pickLooseLocationMatch(defaults, locationList);
    const readiness = {
      hasMerchantLocation: Boolean(matchedLocation),
      hasPaymentPolicy: paymentPolicyList.length > 0,
      hasReturnPolicy: returnPolicyList.length > 0,
      hasFulfillmentPolicy: fulfillmentPolicyList.length > 0,
      warnings: [],
    };

    if (!readiness.hasMerchantLocation) {
      readiness.warnings.push(buildMissingWarning("merchant location"));
    }
    if (!readiness.hasPaymentPolicy) {
      readiness.warnings.push(buildMissingWarning("payment policy"));
    }
    if (!readiness.hasReturnPolicy) {
      readiness.warnings.push(buildMissingWarning("return policy"));
    }
    if (!readiness.hasFulfillmentPolicy) {
      readiness.warnings.push(buildMissingWarning("fulfillment policy"));
    }

    return readiness;
  }

  async function getStatus(sessionId) {
    const seller = await sellerContextService.resolve(sessionId);
    const record = await onboardingStore.get(seller.sellerKey);
    const defaults = record?.defaults || null;
    const readiness = await getReadiness(sessionId, defaults);

    return {
      connected: true,
      completed: Boolean(record?.completed && defaults),
      sellerKey: seller.sellerKey,
      defaultsPresent: Boolean(defaults),
      ebayReadiness: readiness,
      resolvedSetup: record?.resolvedSetup || null,
    };
  }

  async function getDefaults(sessionId) {
    const seller = await sellerContextService.resolve(sessionId);
    const record = await onboardingStore.get(seller.sellerKey);
    return {
      sellerKey: seller.sellerKey,
      defaults: record?.defaults || null,
      completed: Boolean(record?.completed && record?.defaults),
      resolvedSetup: record?.resolvedSetup || null,
    };
  }

  async function saveDefaults(sessionId, rawDefaults) {
    const seller = await sellerContextService.resolve(sessionId);
    const defaults = sellerOnboardingDefaultsSchema.parse(rawDefaults);
    await onboardingStore.save(seller.sellerKey, defaults, {
      environment: config.ebay.environment,
    });
    const readiness = await getReadiness(sessionId, defaults);

    return {
      connected: true,
      completed: true,
      sellerKey: seller.sellerKey,
      defaults,
      defaultsPresent: true,
      ebayReadiness: readiness,
      resolvedSetup: (await onboardingStore.get(seller.sellerKey))?.resolvedSetup || null,
    };
  }

  async function requireDefaults(sessionId) {
    const seller = await sellerContextService.resolve(sessionId);
    const record = await onboardingStore.get(seller.sellerKey);

    if (!record?.defaults) {
      throw new AppError({
        status: 412,
        code: "ONBOARDING_REQUIRED",
        message:
          "Complete seller onboarding defaults before trying to publish listings.",
      });
    }

    return record.defaults;
  }

  return {
    getDefaults,
    getStatus,
    getReadiness,
    requireDefaults,
    saveDefaults,
  };
}

module.exports = {
  createOnboardingService,
};
