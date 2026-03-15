const { createHash } = require("node:crypto");
const { AppError } = require("../../lib/app-error");

const CONDITION_TO_INVENTORY_ENUM = {
  new: "NEW",
  open_box: "LIKE_NEW",
  used_excellent: "USED_EXCELLENT",
  used_very_good: "USED_VERY_GOOD",
  used_good: "USED_GOOD",
  used_fair: "USED_ACCEPTABLE",
  for_parts: "FOR_PARTS_OR_NOT_WORKING",
};

function normalizePhotoBaseUrl(value) {
  return String(value).replace(/\/$/, "");
}

function isManagedMediaUrl(allowedBaseUrl, candidateUrl) {
  try {
    const base = new URL(`${allowedBaseUrl}/media/listing-photos/`);
    const candidate = new URL(candidateUrl);
    return (
      candidate.origin === base.origin &&
      candidate.pathname.startsWith(base.pathname)
    );
  } catch (_error) {
    return false;
  }
}

function buildSku(draft, issuedAt = new Date()) {
  const timestamp = issuedAt.toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const suffix = createHash("sha1")
    .update(
      JSON.stringify({
        title: draft.title,
        categoryId: draft.categoryId,
        price: draft.price,
        quantity: draft.quantity,
      })
    )
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();

  return `EGL-${timestamp}-${suffix}`.slice(0, 50);
}

function formatPrice(price) {
  return Number(price).toFixed(2);
}

function mapCondition(condition) {
  const mapped = CONDITION_TO_INVENTORY_ENUM[condition];
  if (!mapped) {
    throw new AppError({
      status: 400,
      code: "UNSUPPORTED_LISTING_CONDITION",
      message:
        "Listing draft condition must map to a supported eBay inventory condition before publish.",
      details: {
        condition,
        supportedConditions: Object.keys(CONDITION_TO_INVENTORY_ENUM).sort(),
      },
    });
  }
  return mapped;
}

function buildAspects(itemSpecifics) {
  const aspects = {};

  for (const [rawName, rawValue] of Object.entries(itemSpecifics || {})) {
    const name = String(rawName || "").trim();
    if (!name) {
      continue;
    }

    const value =
      typeof rawValue === "string" ? rawValue.trim() : String(rawValue);
    if (!value) {
      continue;
    }

    if (!aspects[name]) {
      aspects[name] = [];
    }

    if (!aspects[name].includes(value)) {
      aspects[name].push(value);
    }
  }

  return aspects;
}

function createMapListingDraftToEbayService(config) {
  const mediaBaseUrl = normalizePhotoBaseUrl(
    config.media.publicBaseUrl || config.publicBaseUrl
  );

  function map(input) {
    const { draft, sellerSetup } = input;
    const marketplaceId = sellerSetup.marketplaceId || config.ebay.marketplaceId;
    const currency = sellerSetup.currency || "USD";

    for (const photoUrl of draft.photos || []) {
      if (!isManagedMediaUrl(mediaBaseUrl, photoUrl)) {
        throw new AppError({
          status: 400,
          code: "UNMANAGED_MEDIA_URL",
          message:
            "Only backend-owned media URLs can be used for eBay publish requests.",
          details: {
            photoUrl,
            expectedBaseUrl: `${mediaBaseUrl}/media/listing-photos/`,
          },
        });
      }
    }

    const sku =
      typeof input.existingSku === "string" && input.existingSku.trim().length > 0
        ? input.existingSku.trim()
        : buildSku(draft);
    const inventoryItemPayload = {
      availability: {
        shipToLocationAvailability: {
          quantity: draft.quantity,
        },
      },
      condition: mapCondition(draft.condition),
      product: {
        title: draft.title,
        description: draft.description,
        aspects: buildAspects(draft.itemSpecifics),
        ...(draft.photos.length > 0
          ? {
              imageUrls: draft.photos,
            }
          : {}),
      },
    };

    const offerPayload = {
      sku,
      marketplaceId,
      format: "FIXED_PRICE",
      availableQuantity: draft.quantity,
      categoryId: draft.categoryId,
      merchantLocationKey: sellerSetup.merchantLocationKey,
      listingDescription: draft.description,
      pricingSummary: {
        price: {
          value: formatPrice(draft.price),
          currency,
        },
      },
      listingPolicies: {
        paymentPolicyId: sellerSetup.paymentPolicyId,
        returnPolicyId: sellerSetup.returnPolicyId,
        fulfillmentPolicyId: sellerSetup.fulfillmentPolicyId,
      },
    };

    return {
      marketplaceId,
      sku,
      inventoryItemPayload,
      offerPayload,
    };
  }

  return {
    map,
  };
}

module.exports = {
  createMapListingDraftToEbayService,
};
