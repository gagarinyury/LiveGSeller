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

  const facts = { ...value };
  const segments = [
    pickFirstNonEmptyString([facts.title]),
    pickFirstNonEmptyString([facts.description]),
    pickFirstNonEmptyString([facts.categoryId])
      ? `category ${String(facts.categoryId).trim()}`
      : undefined,
    pickFirstNonEmptyString([facts.condition])
      ? `condition ${String(facts.condition).trim()}`
      : undefined,
    normalizePriceValue(facts.price)
      ? `price ${normalizePriceValue(facts.price)}`
      : undefined,
  ];

  if (facts.itemSpecifics && typeof facts.itemSpecifics === "object") {
    for (const [key, rawValue] of Object.entries(facts.itemSpecifics)) {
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
    facts,
    factsText: factsText || undefined,
  };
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
        : {}),
  };
}

function normalizeSubmitListingFactsArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const normalizedObjectFacts = normalizeFactsObject(args.facts);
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

module.exports = {
  normalizeStartOrContinueListingArgs,
  normalizeSubmitListingFactsArgs,
};
