function pickFirstNonEmptyString(values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function normalizeFactsValue(value) {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const joined = value
      .filter((item) => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .join(". ");
    return joined || undefined;
  }
  return undefined;
}

function normalizePriceValue(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return String(value);
  }
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (value && typeof value === "object") {
    const numeric = value.value;
    const currency =
      typeof value.currency === "string" && value.currency.trim()
        ? value.currency.trim()
        : "";
    if (typeof numeric === "number" && Number.isFinite(numeric) && numeric >= 0) {
      return currency ? `${numeric} ${currency}` : String(numeric);
    }
  }
  return undefined;
}

function normalizeFactsObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const facts = {};
  if (pickFirstNonEmptyString([value.title])) {
    facts.title = pickFirstNonEmptyString([value.title]);
  }
  if (pickFirstNonEmptyString([value.description])) {
    facts.description = pickFirstNonEmptyString([value.description]);
  }
  if (pickFirstNonEmptyString([value.categoryId])) {
    facts.categoryId = pickFirstNonEmptyString([value.categoryId]);
  }
  if (pickFirstNonEmptyString([value.condition])) {
    facts.condition = pickFirstNonEmptyString([value.condition]);
  }
  if (
    normalizePriceValue(value.price) &&
    (typeof value.price === "number" ||
      (value.price &&
        typeof value.price === "object" &&
        typeof value.price.value === "number" &&
        Number.isFinite(value.price.value)))
  ) {
    if (typeof value.price === "number") {
      facts.price = value.price;
    } else if (
      value.price &&
      typeof value.price === "object" &&
      typeof value.price.value === "number" &&
      Number.isFinite(value.price.value)
    ) {
      facts.price = {
        value: value.price.value,
        ...(typeof value.price.currency === "string" && value.price.currency.trim()
          ? { currency: value.price.currency.trim() }
          : {}),
      };
    }
  }
  if (value.itemSpecifics && typeof value.itemSpecifics === "object") {
    const normalizedItemSpecifics = Object.fromEntries(
      Object.entries(value.itemSpecifics).filter(([, rawValue]) => {
        if (typeof rawValue === "string") {
          return rawValue.trim().length > 0;
        }
        if (typeof rawValue === "number") {
          return Number.isFinite(rawValue);
        }
        return typeof rawValue === "boolean";
      })
    );
    if (Object.keys(normalizedItemSpecifics).length > 0) {
      facts.itemSpecifics = normalizedItemSpecifics;
    }
  }

  const segments = [
    pickFirstNonEmptyString([value.title]),
    pickFirstNonEmptyString([value.description]),
    pickFirstNonEmptyString([value.categoryId])
      ? `category ${String(value.categoryId).trim()}`
      : undefined,
    pickFirstNonEmptyString([value.condition])
      ? `condition ${String(value.condition).trim()}`
      : undefined,
    normalizePriceValue(value.price)
      ? `price ${normalizePriceValue(value.price)}`
      : undefined,
  ];

  if (value.itemSpecifics && typeof value.itemSpecifics === "object") {
    for (const [key, rawValue] of Object.entries(value.itemSpecifics)) {
      if (typeof rawValue === "string" && rawValue.trim()) {
        segments.push(`${key} ${rawValue.trim()}`);
      } else if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
        segments.push(`${key} ${rawValue}`);
      } else if (typeof rawValue === "boolean") {
        segments.push(`${key} ${rawValue}`);
      }
    }
  }

  const factsText = segments.filter(Boolean).join(". ");
  return {
    facts: Object.keys(facts).length > 0 ? facts : undefined,
    factsText: factsText || undefined,
  };
}

function extractStructuredFactsCandidate(args) {
  if (!args || typeof args !== "object") {
    return undefined;
  }

  const candidate = {};
  for (const key of [
    "title",
    "description",
    "categoryId",
    "condition",
    "price",
    "itemSpecifics",
  ]) {
    if (args[key] !== undefined) {
      candidate[key] = args[key];
    }
  }

  return Object.keys(candidate).length > 0 ? candidate : undefined;
}

function normalizeStartOrContinueListingArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const intentText = pickFirstNonEmptyString([
    args.intentText,
    args.intent,
    args.text,
    args.message,
    args.prompt,
    args.query,
    args.utterance,
  ]);
  const draftId = pickFirstNonEmptyString([args.draftId]);

  return {
    ...(draftId ? { draftId } : {}),
    ...(intentText
      ? { intentText }
      : draftId
        ? { intentText: "Continue this draft." }
        : { intentText: "Start a new listing." }),
  };
}

function normalizeSubmitListingFactsArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const structuredFactsCandidate = args.facts || extractStructuredFactsCandidate(args);
  const normalizedObjectFacts = normalizeFactsObject(structuredFactsCandidate);
  const factsText = pickFirstNonEmptyString([
    args.factsText,
    normalizedObjectFacts?.factsText,
    normalizeFactsValue(args.facts),
    normalizeFactsValue(args.fact),
    normalizeFactsValue(args.text),
    normalizeFactsValue(args.message),
    normalizeFactsValue(args.utterance),
  ]);

  return {
    ...args,
    ...(normalizedObjectFacts?.facts ? { facts: normalizedObjectFacts.facts } : {}),
    ...(factsText ? { factsText } : {}),
  };
}

function normalizeApplyListingEditArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const draftId = pickFirstNonEmptyString([args.draftId]);
  const structuredFactsCandidate = args.facts || extractStructuredFactsCandidate(args);
  const normalizedObjectFacts = normalizeFactsObject(structuredFactsCandidate);
  const editText = pickFirstNonEmptyString([
    args.editText,
    args.editFacts,
    args.factsText,
    normalizedObjectFacts?.factsText,
    normalizeFactsValue(args.facts),
    normalizeFactsValue(args.fact),
    normalizeFactsValue(args.text),
    normalizeFactsValue(args.message),
    normalizeFactsValue(args.utterance),
    normalizePriceValue(args.price)
      ? `Change price to ${normalizePriceValue(args.price)}.`
      : undefined,
  ]);

  return {
    ...(draftId ? { draftId } : {}),
    ...(editText ? { editText } : {}),
  };
}

function normalizeRequestPublishReviewArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const draftId = pickFirstNonEmptyString([
    args.draftId,
    args.id,
    args.listingDraftId,
  ]);

  return draftId ? { draftId } : {};
}

module.exports = {
  normalizeApplyListingEditArgs,
  normalizeRequestPublishReviewArgs,
  normalizeStartOrContinueListingArgs,
  normalizeSubmitListingFactsArgs,
};
