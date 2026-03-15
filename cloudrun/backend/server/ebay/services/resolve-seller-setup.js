const { AppError } = require("../../lib/app-error");

const EBAY_SELLING_POLICY_PROGRAM = "SELLING_POLICY_MANAGEMENT";
const DEFAULT_CATEGORY_TYPE = "ALL_EXCLUDING_MOTORS_VEHICLES";
const LOCATION_TYPE = "WAREHOUSE";
const MARKETPLACE_CONFIG = {
  EBAY_US: {
    currency: "USD",
    primaryCountry: "US",
    acceptLanguage: "en-US",
  },
  EBAY_GB: {
    currency: "GBP",
    primaryCountry: "GB",
    acceptLanguage: "en-GB",
  },
  EBAY_FR: {
    currency: "EUR",
    primaryCountry: "FR",
    acceptLanguage: "fr-FR",
  },
  EBAY_DE: {
    currency: "EUR",
    primaryCountry: "DE",
    acceptLanguage: "de-DE",
  },
  EBAY_IT: {
    currency: "EUR",
    primaryCountry: "IT",
    acceptLanguage: "it-IT",
  },
  EBAY_ES: {
    currency: "EUR",
    primaryCountry: "ES",
    acceptLanguage: "es-ES",
  },
  EBAY_CA: {
    currency: "CAD",
    primaryCountry: "CA",
    acceptLanguage: "en-CA",
  },
  EBAY_AU: {
    currency: "AUD",
    primaryCountry: "AU",
    acceptLanguage: "en-AU",
  },
};

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeUpper(value) {
  return normalizeString(value).toUpperCase();
}

function normalizeLower(value) {
  return normalizeString(value).toLowerCase();
}

function normalizeNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasDefaultCategoryType(categoryTypes) {
  return Array.isArray(categoryTypes)
    ? categoryTypes.some((categoryType) => categoryType?.name === DEFAULT_CATEGORY_TYPE)
    : false;
}

function getFirstError(error) {
  const errors = error?.details?.response?.errors;
  return Array.isArray(errors) && errors.length > 0 ? errors[0] : null;
}

function getErrorParameters(error) {
  const firstError = getFirstError(error);
  return Array.isArray(firstError?.parameters) ? firstError.parameters : [];
}

function extractDuplicatePolicyId(error) {
  const supportedParameterNames = new Set([
    "duplicatePolicyId",
    "DuplicateProfileId",
    "Shipping Profile Id",
  ]);

  for (const parameter of getErrorParameters(error)) {
    if (
      typeof parameter?.name === "string" &&
      supportedParameterNames.has(parameter.name) &&
      typeof parameter?.value === "string" &&
      parameter.value.trim().length > 0
    ) {
      return parameter.value.trim();
    }
  }

  return null;
}

function isEbayReauthError(error) {
  return (
    error instanceof AppError &&
    error.code === "EBAY_API_REQUEST_FAILED" &&
    (error.details?.status === 401 || error.details?.status === 403)
  );
}

function translateEbayScopeError(error, message) {
  if (isEbayReauthError(error)) {
    throw new AppError({
      status: 412,
      code: "EBAY_REAUTH_REQUIRED",
      message,
      details: error.details,
    });
  }

  throw error;
}

function buildLocationKey(defaults) {
  const namePart =
    normalizeLower(defaults.merchantLocation.name).replace(/[^a-z0-9]+/g, "-") ||
    "warehouse";
  const postalPart =
    normalizeLower(defaults.merchantLocation.postalCode).replace(/[^a-z0-9]+/g, "") ||
    "postal";
  const rawKey = `${namePart}-${postalPart}`;
  return rawKey.slice(0, 64);
}

function getLocationAddress(location) {
  return location?.location?.address || location?.location?.postalAddress || {};
}

function isEnabledLocation(location) {
  return normalizeUpper(location?.merchantLocationStatus || "ENABLED") !== "DISABLED";
}

function matchesLocation(defaults, location) {
  if (!isEnabledLocation(location)) {
    return false;
  }

  const address = getLocationAddress(location);

  return (
    normalizeLower(location?.name) === normalizeLower(defaults.merchantLocation.name) &&
    normalizeLower(address?.addressLine1) ===
      normalizeLower(defaults.merchantLocation.addressLine1) &&
    normalizeLower(address?.postalCode) ===
      normalizeLower(defaults.merchantLocation.postalCode) &&
    normalizeUpper(address?.country) ===
      normalizeUpper(defaults.merchantLocation.countryCode)
  );
}

function matchesPaymentPolicy(policy, defaults) {
  return (
    Boolean(policy?.paymentPolicyId) &&
    hasDefaultCategoryType(policy?.categoryTypes) &&
    Boolean(policy?.immediatePay) === Boolean(defaults.payment.immediatePayRequired)
  );
}

function matchesReturnPolicyExactly(policy, defaults) {
  if (!policy?.returnPolicyId || !hasDefaultCategoryType(policy?.categoryTypes)) {
    return false;
  }

  if (Boolean(policy?.returnsAccepted) !== Boolean(defaults.returns.accepted)) {
    return false;
  }

  if (!defaults.returns.accepted) {
    return true;
  }

  return (
    normalizeNumber(policy?.returnPeriod?.value) ===
      normalizeNumber(defaults.returns.returnWindowDays) &&
    normalizeUpper(policy?.returnShippingCostPayer) ===
      normalizeUpper(defaults.returns.returnShippingPayer)
  );
}

function matchesReturnPolicyCompatible(policy, defaults) {
  return (
    Boolean(policy?.returnPolicyId) &&
    hasDefaultCategoryType(policy?.categoryTypes) &&
    Boolean(policy?.returnsAccepted) === Boolean(defaults.returns.accepted)
  );
}

function findDomesticShippingOption(policy) {
  return Array.isArray(policy?.shippingOptions)
    ? policy.shippingOptions.find((option) => option?.optionType === "DOMESTIC")
    : null;
}

function findFirstShippingService(option) {
  return Array.isArray(option?.shippingServices) ? option.shippingServices[0] || null : null;
}

function matchesFulfillmentPolicy(policy, defaults) {
  if (!policy?.fulfillmentPolicyId || !hasDefaultCategoryType(policy?.categoryTypes)) {
    return false;
  }

  if (normalizeNumber(policy?.handlingTime?.value) !== defaults.handlingTimeDays) {
    return false;
  }

  const domesticOption = findDomesticShippingOption(policy);
  const service = findFirstShippingService(domesticOption);
  if (!domesticOption || !service) {
    return false;
  }

  if (defaults.domesticShipping.mode === "calculated") {
    return (
      normalizeUpper(domesticOption.costType) === "CALCULATED" &&
      (!defaults.domesticShipping.serviceCode ||
        normalizeUpper(service.shippingServiceCode) ===
          normalizeUpper(defaults.domesticShipping.serviceCode))
    );
  }

  if (normalizeUpper(domesticOption.costType) !== "FLAT_RATE") {
    return false;
  }

  const shippingCost = normalizeNumber(service?.shippingCost?.value);

  if (defaults.domesticShipping.mode === "free") {
    return (
      service?.freeShipping === true ||
      shippingCost === 0
    );
  }

  return (
    shippingCost !== null &&
    defaults.domesticShipping.flatCost !== undefined &&
    Math.abs(shippingCost - defaults.domesticShipping.flatCost) < 0.001 &&
    (!defaults.domesticShipping.serviceCode ||
      normalizeUpper(service.shippingServiceCode) ===
        normalizeUpper(defaults.domesticShipping.serviceCode))
  );
}

function buildLocationPayload(defaults) {
  return {
    merchantLocationStatus: "ENABLED",
    name: defaults.merchantLocation.name,
    locationTypes: [LOCATION_TYPE],
    location: {
      address: {
        addressLine1: defaults.merchantLocation.addressLine1,
        city: defaults.merchantLocation.city,
        stateOrProvince: defaults.merchantLocation.stateOrProvince,
        postalCode: defaults.merchantLocation.postalCode,
        country: defaults.merchantLocation.countryCode,
      },
    },
  };
}

function buildPaymentPolicyPayload(defaults) {
  return {
    name: `AI Seller Payment ${defaults.payment.immediatePayRequired ? "Immediate" : "Standard"}`,
    marketplaceId: defaults.marketplaceId,
    categoryTypes: [{ name: DEFAULT_CATEGORY_TYPE }],
    immediatePay: defaults.payment.immediatePayRequired,
  };
}

function buildReturnPolicyPayload(defaults) {
  const base = {
    name: `AI Seller Returns ${defaults.returns.accepted ? "Accepted" : "None"}`,
    marketplaceId: defaults.marketplaceId,
    categoryTypes: [{ name: DEFAULT_CATEGORY_TYPE }],
    returnsAccepted: defaults.returns.accepted,
  };

  if (!defaults.returns.accepted) {
    return base;
  }

  return {
    ...base,
    refundMethod: "MONEY_BACK",
    returnPeriod: {
      value: defaults.returns.returnWindowDays,
      unit: "DAY",
    },
    returnShippingCostPayer: normalizeUpper(defaults.returns.returnShippingPayer),
  };
}

function parseBoolean(value) {
  return value === true || String(value).toLowerCase() === "true";
}

function resolveShippingCostType(mode) {
  return mode === "calculated" ? "CALCULATED" : "FLAT";
}

function chooseShippingService(services, options) {
  const matchingServices = services.filter((service) => {
    const isInternational =
      parseBoolean(service?.internationalService) ||
      normalizeUpper(service?.shippingServiceType) === "INTERNATIONAL";
    if (options.international !== isInternational) {
      return false;
    }

    if (service?.validForSellingFlow === false) {
      return false;
    }

    const supportedCostTypes = Array.isArray(service?.shippingCostTypes)
      ? service.shippingCostTypes.map((option) => normalizeUpper(option))
      : [];

    if (
      supportedCostTypes.length > 0 &&
      !supportedCostTypes.includes(resolveShippingCostType(options.mode))
    ) {
      return false;
    }

    return (
      typeof service?.shippingService === "string" &&
      service.shippingService.trim().length > 0
    );
  });

  return matchingServices[0] || null;
}

async function resolveShippingService(ebayClient, appAccessToken, marketplaceId, options) {
  if (normalizeString(options.explicitServiceCode)) {
    return {
      shippingServiceCode: options.explicitServiceCode,
      shippingCarrierCode: options.explicitCarrierCode || undefined,
    };
  }

  const marketplaceConfig = MARKETPLACE_CONFIG[marketplaceId];
  const response = await ebayClient.getShippingServices(
    appAccessToken,
    marketplaceId,
    marketplaceConfig?.acceptLanguage
  );
  const services = Array.isArray(response?.shippingServices)
    ? response.shippingServices
    : [];
  const selectedService = chooseShippingService(services, options);

  if (!selectedService) {
    throw new AppError({
      status: 412,
      code: "ONBOARDING_SHIPPING_SERVICE_UNAVAILABLE",
      message:
        "eBay did not return a compatible shipping service for the selected marketplace and shipping mode.",
      details: {
        marketplaceId,
        international: options.international,
        mode: options.mode,
      },
    });
  }

  return {
    shippingServiceCode: String(selectedService.shippingService),
    shippingCarrierCode:
      typeof selectedService.shippingCarrier === "string"
        ? selectedService.shippingCarrier
        : undefined,
  };
}

function buildFulfillmentPolicyPayload(defaults, shippingContext) {
  const marketplaceConfig = MARKETPLACE_CONFIG[defaults.marketplaceId];
  const currency = marketplaceConfig.currency;
  const domesticService = shippingContext.domesticService;
  const domesticOption =
    defaults.domesticShipping.mode === "calculated"
      ? {
          optionType: "DOMESTIC",
          costType: "CALCULATED",
          shippingServices: [
            {
              sortOrder: 1,
              shippingCarrierCode: domesticService.shippingCarrierCode,
              shippingServiceCode: domesticService.shippingServiceCode,
              buyerResponsibleForShipping: false,
              buyerResponsibleForPickup: false,
            },
          ],
        }
      : {
          optionType: "DOMESTIC",
          costType: "FLAT_RATE",
          shippingServices: [
            {
              sortOrder: 1,
              shippingCarrierCode: domesticService.shippingCarrierCode,
              shippingServiceCode: domesticService.shippingServiceCode,
              freeShipping: defaults.domesticShipping.mode === "free",
              shippingCost: {
                value:
                  defaults.domesticShipping.mode === "free"
                    ? "0.00"
                    : Number(defaults.domesticShipping.flatCost || 0).toFixed(2),
                currency,
              },
              additionalShippingCost: {
                value: "0.00",
                currency,
              },
              buyerResponsibleForShipping: false,
              buyerResponsibleForPickup: false,
            },
          ],
        };

  const shippingOptions = [domesticOption];

  if (defaults.internationalShipping.enabled) {
    const internationalService = shippingContext.internationalService;

    shippingOptions.push(
      defaults.internationalShipping.mode === "calculated"
        ? {
            optionType: "INTERNATIONAL",
            costType: "CALCULATED",
            shippingServices: [
              {
                sortOrder: 1,
                shippingCarrierCode: internationalService.shippingCarrierCode,
                shippingServiceCode: internationalService.shippingServiceCode,
                buyerResponsibleForShipping: false,
                buyerResponsibleForPickup: false,
              },
            ],
          }
        : {
            optionType: "INTERNATIONAL",
            costType: "FLAT_RATE",
            shippingServices: [
              {
                sortOrder: 1,
                shippingCarrierCode: internationalService.shippingCarrierCode,
                shippingServiceCode: internationalService.shippingServiceCode,
                freeShipping: defaults.internationalShipping.mode === "free",
                shippingCost: {
                  value:
                    defaults.internationalShipping.mode === "free"
                      ? "0.00"
                      : Number(defaults.internationalShipping.flatCost || 0).toFixed(2),
                  currency,
                },
                additionalShippingCost: {
                  value: "0.00",
                  currency,
                },
                buyerResponsibleForShipping: false,
                buyerResponsibleForPickup: false,
              },
            ],
          }
    );
  }

  return {
    name: `AI Seller Fulfillment ${defaults.domesticShipping.mode} ${defaults.handlingTimeDays}d`,
    marketplaceId: defaults.marketplaceId,
    categoryTypes: [{ name: DEFAULT_CATEGORY_TYPE }],
    handlingTime: {
      value: defaults.handlingTimeDays,
      unit: "DAY",
    },
    shippingOptions,
    globalShipping: false,
    pickupDropOff: false,
    freightShipping: false,
  };
}

function resolveMarketplace(defaults) {
  const marketplaceId = normalizeUpper(defaults.marketplaceId);
  const marketplaceConfig = MARKETPLACE_CONFIG[marketplaceId];
  if (!marketplaceConfig) {
    throw new AppError({
      status: 400,
      code: "UNSUPPORTED_MARKETPLACE",
      message: `Marketplace ${defaults.marketplaceId} is not supported yet.`,
    });
  }

  return marketplaceId;
}

function pickAnyDefaultCategoryPolicy(items, idField) {
  return (
    items.find((item) => item?.[idField] && hasDefaultCategoryType(item?.categoryTypes)) ||
    null
  );
}

function buildResolvedSetupPayload(nextValues = {}) {
  return {
    ...nextValues,
  };
}

function createResolveSellerSetupService({
  config,
  onboardingService,
  onboardingStore,
  sellerContextService,
  ebayAuthGateway,
  ebayClient,
}) {
  async function ensureSellingPolicyProgram(accessToken) {
    try {
      const optedInPrograms = await ebayClient.getOptedInPrograms(accessToken);
      const programs = Array.isArray(optedInPrograms?.programs)
        ? optedInPrograms.programs
        : [];
      const alreadyOptedIn = programs.some(
        (program) => program?.programType === EBAY_SELLING_POLICY_PROGRAM
      );

      if (!alreadyOptedIn) {
        await ebayClient.optInToProgram(accessToken, EBAY_SELLING_POLICY_PROGRAM);
      }
    } catch (error) {
      translateEbayScopeError(
        error,
        "Reconnect eBay to grant permissions required for seller policy setup."
      );
    }
  }

  async function resolveMerchantLocation(accessToken, sellerKey, defaults, existingRecord) {
    const explicitKey = normalizeString(defaults.merchantLocation.locationKey);
    const resolvedSetup = existingRecord?.resolvedSetup || {};

    if (explicitKey) {
      try {
        const location = await ebayClient.getInventoryLocation(accessToken, explicitKey);
        if (isEnabledLocation(location)) {
          await onboardingStore.save(
            sellerKey,
            {
              ...defaults,
              merchantLocation: {
                ...defaults.merchantLocation,
                locationKey: explicitKey,
              },
            },
            {
              environment: config.ebay.environment,
              resolvedSetup: buildResolvedSetupPayload({
                ...resolvedSetup,
                merchantLocationKey: explicitKey,
              }),
            }
          );
          return explicitKey;
        }
      } catch (error) {
        if (
          !(error instanceof AppError) ||
          error.code !== "EBAY_API_REQUEST_FAILED" ||
          error.details?.status !== 404
        ) {
          throw error;
        }
      }
    }

    const locationList = await ebayClient.getInventoryLocations(accessToken);
    const locations = Array.isArray(locationList?.locations) ? locationList.locations : [];
    const matchedLocation = locations.find((location) => matchesLocation(defaults, location));
    if (matchedLocation?.merchantLocationKey) {
      const merchantLocationKey = String(matchedLocation.merchantLocationKey);
      await onboardingStore.save(
        sellerKey,
        {
          ...defaults,
          merchantLocation: {
            ...defaults.merchantLocation,
            locationKey: merchantLocationKey,
          },
        },
        {
          environment: config.ebay.environment,
          resolvedSetup: buildResolvedSetupPayload({
            ...resolvedSetup,
            merchantLocationKey,
          }),
        }
      );
      return merchantLocationKey;
    }

    const merchantLocationKey = buildLocationKey(defaults);
    await ebayClient.createInventoryLocation(
      accessToken,
      merchantLocationKey,
      buildLocationPayload(defaults)
    );
    await onboardingStore.save(
      sellerKey,
      {
        ...defaults,
        merchantLocation: {
          ...defaults.merchantLocation,
          locationKey: merchantLocationKey,
        },
      },
      {
        environment: config.ebay.environment,
        resolvedSetup: buildResolvedSetupPayload({
          ...resolvedSetup,
          merchantLocationKey,
        }),
      }
    );
    return merchantLocationKey;
  }

  async function resolvePaymentPolicy(accessToken, defaults, existingRecord) {
    const policies = await ebayClient.getPaymentPolicies(accessToken, defaults.marketplaceId);
    const paymentPolicies = Array.isArray(policies?.paymentPolicies)
      ? policies.paymentPolicies
      : [];

    const exact = paymentPolicies.find((policy) => matchesPaymentPolicy(policy, defaults));
    if (exact?.paymentPolicyId) {
      return String(exact.paymentPolicyId);
    }

    const fallback = pickAnyDefaultCategoryPolicy(paymentPolicies, "paymentPolicyId");
    if (fallback?.paymentPolicyId) {
      return String(fallback.paymentPolicyId);
    }

    try {
      const created = await ebayClient.createPaymentPolicy(
        accessToken,
        buildPaymentPolicyPayload(defaults)
      );
      return String(created?.paymentPolicyId);
    } catch (error) {
      const duplicatePolicyId = extractDuplicatePolicyId(error);
      if (duplicatePolicyId) {
        return duplicatePolicyId;
      }
      throw error;
    }
  }

  async function resolveReturnPolicy(accessToken, defaults) {
    const policies = await ebayClient.getReturnPolicies(accessToken, defaults.marketplaceId);
    const returnPolicies = Array.isArray(policies?.returnPolicies)
      ? policies.returnPolicies
      : [];

    const exact = returnPolicies.find((policy) =>
      matchesReturnPolicyExactly(policy, defaults)
    );
    if (exact?.returnPolicyId) {
      return String(exact.returnPolicyId);
    }

    const fallback = returnPolicies.find((policy) =>
      matchesReturnPolicyCompatible(policy, defaults)
    );
    if (fallback?.returnPolicyId) {
      return String(fallback.returnPolicyId);
    }

    try {
      const created = await ebayClient.createReturnPolicy(
        accessToken,
        buildReturnPolicyPayload(defaults)
      );
      return String(created?.returnPolicyId);
    } catch (error) {
      const duplicatePolicyId = extractDuplicatePolicyId(error);
      if (duplicatePolicyId) {
        return duplicatePolicyId;
      }
      throw error;
    }
  }

  async function resolveFulfillmentPolicy(accessToken, defaults) {
    const policies = await ebayClient.getFulfillmentPolicies(
      accessToken,
      defaults.marketplaceId
    );
    const fulfillmentPolicies = Array.isArray(policies?.fulfillmentPolicies)
      ? policies.fulfillmentPolicies
      : [];

    const exact = fulfillmentPolicies.find((policy) =>
      matchesFulfillmentPolicy(policy, defaults)
    );
    if (exact?.fulfillmentPolicyId) {
      return String(exact.fulfillmentPolicyId);
    }

    const fallback = pickAnyDefaultCategoryPolicy(
      fulfillmentPolicies,
      "fulfillmentPolicyId"
    );
    if (fallback?.fulfillmentPolicyId) {
      return String(fallback.fulfillmentPolicyId);
    }

    try {
      const appAccessToken = await ebayAuthGateway.getApplicationAccessToken();
      const shippingContext = {
        domesticService: await resolveShippingService(
          ebayClient,
          appAccessToken,
          defaults.marketplaceId,
          {
            international: false,
            mode: defaults.domesticShipping.mode,
            explicitServiceCode: defaults.domesticShipping.serviceCode,
          }
        ),
        internationalService: defaults.internationalShipping.enabled
          ? await resolveShippingService(
              ebayClient,
              appAccessToken,
              defaults.marketplaceId,
              {
                international: true,
                mode: defaults.internationalShipping.mode,
                explicitServiceCode: defaults.internationalShipping.serviceCode,
              }
            )
          : null,
      };
      const created = await ebayClient.createFulfillmentPolicy(
        accessToken,
        buildFulfillmentPolicyPayload(defaults, shippingContext)
      );
      return String(created?.fulfillmentPolicyId);
    } catch (error) {
      const duplicatePolicyId = extractDuplicatePolicyId(error);
      if (duplicatePolicyId) {
        return duplicatePolicyId;
      }
      throw error;
    }
  }

  async function resolve(sessionId) {
    const defaults = await onboardingService.requireDefaults(sessionId);
    const seller = await sellerContextService.resolve(sessionId);
    const existingRecord = await onboardingStore.get(seller.sellerKey);
    const marketplaceId = resolveMarketplace(defaults);
    const marketplaceConfig = MARKETPLACE_CONFIG[marketplaceId];
    const accessToken = await ebayAuthGateway.getSellerAccessToken(sessionId);

    if (
      normalizeUpper(defaults.merchantLocation.countryCode) !== marketplaceConfig.primaryCountry &&
      !defaults.internationalShipping.enabled
    ) {
      throw new AppError({
        status: 412,
        code: "ONBOARDING_INTERNATIONAL_SHIPPING_REQUIRED",
        message:
          "Enable international shipping when your ship-from country differs from the selected marketplace.",
      });
    }

    try {
      await ensureSellingPolicyProgram(accessToken);
      const merchantLocationKey = await resolveMerchantLocation(
        accessToken,
        seller.sellerKey,
        defaults,
        existingRecord
      );
      const paymentPolicyId = await resolvePaymentPolicy(
        accessToken,
        defaults,
        existingRecord
      );
      const returnPolicyId = await resolveReturnPolicy(accessToken, defaults);
      const fulfillmentPolicyId = await resolveFulfillmentPolicy(accessToken, defaults);

      await onboardingStore.saveResolvedSetup(
        seller.sellerKey,
        {
          merchantLocationKey,
          paymentPolicyId,
          returnPolicyId,
          fulfillmentPolicyId,
        },
        {
          environment: config.ebay.environment,
        }
      );

      return {
        marketplaceId,
        currency: marketplaceConfig.currency,
        contentLanguage: marketplaceConfig.acceptLanguage,
        merchantLocationKey,
        paymentPolicyId,
        returnPolicyId,
        fulfillmentPolicyId,
      };
    } catch (error) {
      translateEbayScopeError(
        error,
        "Reconnect eBay to grant permissions required for seller setup and publishing."
      );
    }
  }

  return {
    resolve,
  };
}

module.exports = {
  createResolveSellerSetupService,
  DEFAULT_CATEGORY_TYPE,
};
