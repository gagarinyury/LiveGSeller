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

  return {
    ...args,
    ...(intentText ? { intentText } : {}),
  };
}

function normalizeSubmitListingFactsArgs(rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const factsText = pickFirstNonEmptyString([
    args.factsText,
    normalizeFactsValue(args.facts),
    normalizeFactsValue(args.fact),
    normalizeFactsValue(args.text),
    normalizeFactsValue(args.message),
    normalizeFactsValue(args.utterance),
  ]);

  return {
    ...args,
    ...(factsText ? { factsText } : {}),
  };
}

module.exports = {
  normalizeStartOrContinueListingArgs,
  normalizeSubmitListingFactsArgs,
};
