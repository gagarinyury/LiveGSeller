#!/usr/bin/env node

require("dotenv-flow").config();

const fs = require("node:fs/promises");
const path = require("node:path");
const readline = require("node:readline");
const { GoogleGenAI, Modality } = require("@google/genai");
const { signValue } = require("../server/lib/crypto");

const DEFAULT_BACKEND_URL =
  process.env.LIVE_CLI_BACKEND_URL ||
  "https://live-agent-backend-44dyqtldla-ew.a.run.app";
const DEFAULT_MODEL =
  process.env.REACT_APP_GEMINI_MODEL ||
  "models/gemini-2.5-flash-native-audio-latest";
const COOKIE_NAME = process.env.APP_SESSION_COOKIE_NAME || "ebay_live_session";
const SESSION_SECRET = process.env.APP_SESSION_SECRET || "";
const SYSTEM_INSTRUCTION =
  'You are a live eBay listing assistant. Backend tools and backend planning are authoritative. Use only these high-level tools: start_or_continue_listing, submit_listing_facts, request_publish_review, apply_listing_edit, and confirm_publish_listing. Do not try to manage low-level draft lifecycle yourself. After the user starts a listing, act aggressively by using the high-level tools so the backend can normalize facts, run safe actions, and ask only for genuinely missing information. When you already know listing facts, prefer sending them through submit_listing_facts immediately. factsText may be plain text, and if you already know structured fields you may include them in facts, such as title, description, categoryId, condition, price, and itemSpecifics. For apply_listing_edit, always send the edit in the editText field. Never use editFacts. For request_publish_review and confirm_publish_listing, always include draftId when known. Never send an empty tool call if you already know the intent or facts. Never claim that a tool was used, a draft was created, a review is ready, or a listing was published unless that result has already been confirmed by a backend tool response in this conversation turn. Do not narrate planned tool usage as if it already happened. When the draft is ready, tell the user exactly: "Your draft is ready. You can publish it or edit it." Never assume a publish completed until the confirmation flow succeeds. If the listing is already published and the user wants to change it, call apply_listing_edit directly. Do not call start_or_continue_listing for published listing edits. After apply_listing_edit on a published listing, do not call request_publish_review unless the user explicitly asked for a review. Wait for explicit confirmation and then call confirm_publish_listing. If the user wants to end a published listing, call apply_listing_edit with editText that clearly ends the listing, then wait for confirmation and call confirm_publish_listing.';

function parseArgs(argv) {
  const parsed = {
    backendUrl: DEFAULT_BACKEND_URL,
    model: DEFAULT_MODEL,
    prompt: null,
    sessionId: null,
    cookie: null,
    timeoutMs: 60000,
    idleMs: 4000,
    autoConfirm: false,
    interactive: false,
    textResponse: false,
    photoDir: null,
    autoAttachPhotos: true,
    scenario: null,
    dryRun: false,
    summaryFile: null,
    itemTitle: null,
    factsText: null,
    expectedCategoryId: null,
    draftId: null,
    offerId: null,
    listingId: null,
    reviseText: null,
    brand: null,
    modelName: null,
    color: null,
    storage: null,
    price: null,
    condition: null,
    description: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--backend-url" && next) {
      parsed.backendUrl = next;
      i += 1;
    } else if (arg === "--model" && next) {
      parsed.model = next;
      i += 1;
    } else if (arg === "--prompt" && next) {
      parsed.prompt = next;
      i += 1;
    } else if (arg === "--session-id" && next) {
      parsed.sessionId = next;
      i += 1;
    } else if (arg === "--cookie" && next) {
      parsed.cookie = next;
      i += 1;
    } else if (arg === "--timeout-ms" && next) {
      parsed.timeoutMs = Number(next);
      i += 1;
    } else if (arg === "--idle-ms" && next) {
      parsed.idleMs = Number(next);
      i += 1;
    } else if (arg === "--auto-confirm") {
      parsed.autoConfirm = true;
    } else if (arg === "--interactive") {
      parsed.interactive = true;
    } else if (arg === "--text-response") {
      parsed.textResponse = true;
    } else if (arg === "--photo-dir" && next) {
      parsed.photoDir = next;
      i += 1;
    } else if (arg === "--no-auto-attach-photos") {
      parsed.autoAttachPhotos = false;
    } else if (arg === "--scenario" && next) {
      parsed.scenario = next;
      i += 1;
    } else if (arg === "--dry-run") {
      parsed.dryRun = true;
    } else if (arg === "--summary-file" && next) {
      parsed.summaryFile = next;
      i += 1;
    } else if (arg === "--item-title" && next) {
      parsed.itemTitle = next;
      i += 1;
    } else if (arg === "--facts-text" && next) {
      parsed.factsText = next;
      i += 1;
    } else if (arg === "--expected-category-id" && next) {
      parsed.expectedCategoryId = next;
      i += 1;
    } else if (arg === "--draft-id" && next) {
      parsed.draftId = next;
      i += 1;
    } else if (arg === "--offer-id" && next) {
      parsed.offerId = next;
      i += 1;
    } else if (arg === "--listing-id" && next) {
      parsed.listingId = next;
      i += 1;
    } else if (arg === "--revise-text" && next) {
      parsed.reviseText = next;
      i += 1;
    } else if (arg === "--brand" && next) {
      parsed.brand = next;
      i += 1;
    } else if (arg === "--model-name" && next) {
      parsed.modelName = next;
      i += 1;
    } else if (arg === "--color" && next) {
      parsed.color = next;
      i += 1;
    } else if (arg === "--storage" && next) {
      parsed.storage = next;
      i += 1;
    } else if (arg === "--price" && next) {
      parsed.price = Number(next);
      i += 1;
    } else if (arg === "--condition" && next) {
      parsed.condition = next;
      i += 1;
    } else if (arg === "--description" && next) {
      parsed.description = next;
      i += 1;
    }
  }

  return parsed;
}

class CookieJar {
  constructor(initialCookie) {
    this.cookies = new Map();
    if (initialCookie) {
      for (const chunk of initialCookie.split(";")) {
        const entry = chunk.trim();
        if (!entry) {
          continue;
        }
        const separator = entry.indexOf("=");
        if (separator === -1) {
          continue;
        }
        const name = entry.slice(0, separator).trim();
        const value = entry.slice(separator + 1).trim();
        if (name && value) {
          this.cookies.set(name, value);
        }
      }
    }
  }

  apply(headers = {}) {
    const cookieHeader = this.header();
    if (cookieHeader) {
      return {
        ...headers,
        Cookie: cookieHeader,
      };
    }
    return headers;
  }

  ingest(response) {
    const headerBag = response.headers;
    const setCookies =
      typeof headerBag.getSetCookie === "function"
        ? headerBag.getSetCookie()
        : headerBag.get("set-cookie")
        ? [headerBag.get("set-cookie")]
        : [];

    for (const rawValue of setCookies) {
      if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
        continue;
      }
      const firstChunk = rawValue.split(";")[0];
      const separator = firstChunk.indexOf("=");
      if (separator === -1) {
        continue;
      }
      const name = firstChunk.slice(0, separator).trim();
      const value = firstChunk.slice(separator + 1).trim();
      if (name) {
        this.cookies.set(name, value);
      }
    }
  }

  header() {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

async function fetchJson(url, options, jar) {
  const response = await fetch(url, {
    ...options,
    headers: jar.apply(options?.headers || {}),
  });
  jar.ingest(response);
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch (_error) {
    payload = text;
  }
  return {
    response,
    payload,
  };
}

function buildCookie(options) {
  if (options.cookie) {
    return options.cookie;
  }
  if (!options.sessionId) {
    return null;
  }
  if (!SESSION_SECRET) {
    throw new Error(
      "APP_SESSION_SECRET must be set to sign a session cookie for --session-id."
    );
  }
  const signed = signValue(SESSION_SECRET, options.sessionId);
  return `${COOKIE_NAME}=${encodeURIComponent(signed)}`;
}

function buildFunctionResponse(functionCall, response) {
  return {
    functionResponses: [
      {
        id: functionCall.id,
        name: functionCall.name,
        response,
      },
    ],
  };
}

function normalizeLiveToolArgs(toolName, args, currentDraftId) {
  const input = args && typeof args === "object" ? { ...args } : {};
  if (
    currentDraftId &&
    [
      "submit_listing_facts",
      "request_publish_review",
      "apply_listing_edit",
      "confirm_publish_listing",
    ].includes(toolName) &&
    !(typeof input.draftId === "string" && input.draftId.trim())
  ) {
    input.draftId = currentDraftId;
  }

  if (toolName === "apply_listing_edit") {
    if (!(typeof input.editText === "string" && input.editText.trim())) {
      if (typeof input.editFacts === "string" && input.editFacts.trim()) {
        input.editText = input.editFacts.trim();
      } else if (typeof input.factsText === "string" && input.factsText.trim()) {
        input.editText = input.factsText.trim();
      } else if (typeof input.text === "string" && input.text.trim()) {
        input.editText = input.text.trim();
      } else if (typeof input.message === "string" && input.message.trim()) {
        input.editText = input.message.trim();
      } else if (typeof input.price === "string" && input.price.trim()) {
        input.editText = `Change price to ${input.price.trim()}.`;
      } else if (typeof input.price === "number" && Number.isFinite(input.price)) {
        input.editText = `Change price to ${input.price} EUR.`;
      }
    }
  }

  return input;
}

function extractModelText(serverContent) {
  const parts = serverContent?.modelTurn?.parts;
  if (!Array.isArray(parts)) {
    return "";
  }
  return parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("");
}

function guessMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  switch (extension) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".heic":
      return "image/heic";
    default:
      return "application/octet-stream";
  }
}

async function loadPhotoFiles(photoDir) {
  if (!photoDir) {
    return [];
  }

  const entries = await fs.readdir(photoDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.resolve(photoDir, entry.name))
    .filter((filePath) => /\.(jpe?g|png|webp|heic)$/i.test(filePath))
    .sort((left, right) => left.localeCompare(right));
}

async function recordLiveEvent(jar, backendUrl, payload) {
  try {
    await fetchJson(
      `${backendUrl}/api/agent/live-event`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
      jar
    );
  } catch (_error) {
    // Best-effort instrumentation only.
  }
}

async function uploadListingPhotos(jar, backendUrl, photoDir) {
  const photoFiles = await loadPhotoFiles(photoDir);
  if (photoFiles.length === 0) {
    return [];
  }

  const formData = new FormData();
  for (const filePath of photoFiles) {
    const buffer = await fs.readFile(filePath);
    const blob = new Blob([buffer], {
      type: guessMimeType(filePath),
    });
    formData.append("photos", blob, path.basename(filePath));
  }

  const response = await fetch(`${backendUrl}/api/media/listing-photos`, {
    method: "POST",
    headers: jar.apply(),
    body: formData,
  });
  jar.ingest(response);
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok || !Array.isArray(payload.assets)) {
    throw new Error(
      payload?.message ||
        `Photo upload failed with status ${response.status}`
    );
  }

  return payload.assets;
}

async function attachUploadedPhotos({
  jar,
  backendUrl,
  draftId,
  uploadedAssets,
}) {
  if (!draftId || !Array.isArray(uploadedAssets) || uploadedAssets.length === 0) {
    return null;
  }

  const assetIds = uploadedAssets
    .map((asset) => asset?.assetId)
    .filter((assetId) => typeof assetId === "string" && assetId.length > 0);

  if (assetIds.length === 0) {
    return null;
  }

  const { response, payload } = await fetchJson(
    `${backendUrl}/api/tools/attach-media-to-draft`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        draftId,
        assetIds,
      }),
    },
    jar
  );

  if (!response.ok || !payload?.ok) {
    throw new Error(
      payload?.message ||
        `Attach media failed with status ${response.status}`
    );
  }

  return payload;
}

async function callToolRoute(jar, backendUrl, routePath, payload = null, method = "POST") {
  const requestInit = {
    method,
    headers: {
      Accept: "application/json",
    },
  };
  if (payload !== null) {
    requestInit.headers["Content-Type"] = "application/json";
    requestInit.body = JSON.stringify(payload);
  }
  const { response, payload: responsePayload } = await fetchJson(
    `${backendUrl}${routePath}`,
    requestInit,
    jar
  );
  if (!response.ok || !responsePayload?.ok) {
    throw new Error(
      responsePayload?.message ||
        `Tool route ${routePath} failed with status ${response.status}`
    );
  }
  return responsePayload;
}

async function fetchDraftRecord(jar, backendUrl, draftId) {
  return callToolRoute(
    jar,
    backendUrl,
    `/api/tools/get-listing-draft?draftId=${encodeURIComponent(draftId)}`,
    null,
    "GET"
  );
}

async function fetchDraftList(jar, backendUrl) {
  return callToolRoute(jar, backendUrl, "/api/tools/list-listing-drafts", null, "GET");
}

async function fetchUserListings(jar, backendUrl, query = "") {
  const suffix = query ? `?${query}` : "";
  return callToolRoute(jar, backendUrl, `/api/tools/get-user-listings${suffix}`, null, "GET");
}

async function fetchListingDetails(jar, backendUrl, params) {
  const search = new URLSearchParams();
  if (params.offerId) {
    search.set("offerId", params.offerId);
  }
  if (params.listingId) {
    search.set("listingId", params.listingId);
  }
  return callToolRoute(
    jar,
    backendUrl,
    `/api/tools/get-listing-details?${search.toString()}`,
    null,
    "GET"
  );
}

async function fetchAgentTrace(jar, backendUrl, traceId) {
  return callToolRoute(
    jar,
    backendUrl,
    `/api/agent/trace?traceId=${encodeURIComponent(traceId)}&limit=200`,
    null,
    "GET"
  );
}

function buildDefaultFactsText(options) {
  const segments = [
    options.brand ? `Brand ${options.brand}` : null,
    options.modelName ? `Model ${options.modelName}` : null,
    options.color ? `Color ${options.color}` : null,
    options.storage ? `Storage capacity ${options.storage}` : null,
    options.condition ? `Condition ${options.condition}` : null,
    typeof options.price === "number" && Number.isFinite(options.price)
      ? `Price ${options.price} euros`
      : null,
    options.description ? `Description: ${options.description}` : null,
  ];
  return segments.filter(Boolean).join(". ");
}

function buildScenarioConfig(options) {
  const itemTitle = options.itemTitle || "Apple iPhone 15 Pro Max";
  const factsText =
    options.factsText ||
    buildDefaultFactsText({
      ...options,
      brand: options.brand || "Apple",
      modelName: options.modelName || itemTitle,
      color: options.color || "Silver",
      storage: options.storage || "256 GB",
      condition: options.condition || "used excellent",
      price:
        typeof options.price === "number" && Number.isFinite(options.price)
          ? options.price
          : 500,
      description:
        options.description ||
        `${itemTitle} in excellent used condition with ${options.storage || "256 GB"} storage. Battery health 87 percent.`,
    });

  return {
    scenario: options.scenario,
    itemTitle,
    factsText,
    expectedCategoryId: options.expectedCategoryId || null,
    reviseText: options.reviseText || "Change the price to 515 euros.",
  };
}

function extractFirstNumber(text) {
  if (typeof text !== "string") {
    return null;
  }
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) {
    return null;
  }
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function requireCondition(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  return condition;
}

function resolveToolTraceId(turnResult, harnessSnapshot, toolName, preferredKinds = ["success"]) {
  return (
    findLatestToolTrace(turnResult?.toolExecutions, toolName, preferredKinds) ||
    findLatestToolTrace(harnessSnapshot?.toolExecutions, toolName, preferredKinds) ||
    null
  );
}

async function verifyToolPhaseTrace({
  jar,
  backendUrl,
  turnResult,
  harnessSnapshot,
  toolName,
  phaseName,
  requiredEvents,
  preferredKinds = ["success"],
}) {
  const traceId = requireCondition(
    resolveToolTraceId(turnResult, harnessSnapshot, toolName, preferredKinds),
    `${phaseName} did not expose a traceId for ${toolName}.`
  );
  const traceResponse = await fetchAgentTrace(jar, backendUrl, traceId);
  ensureTraceEvents(traceResponse, traceId, requiredEvents);
  return traceId;
}

function summarizeDraft(record) {
  return {
    draftId: record.draftId,
    status: record.status,
    offerId: record.offerId || null,
    listingId: record.listingId || null,
    photoCount: Array.isArray(record.draft?.photos) ? record.draft.photos.length : 0,
    categoryId: record.draft?.categoryId || null,
    validation: record.validation || null,
  };
}

async function writeSummaryFile(summaryFile, payload) {
  if (!summaryFile) {
    return;
  }
  await fs.writeFile(summaryFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function ensureTraceEvents(traceResponse, traceId, requiredEvents) {
  const items = Array.isArray(traceResponse?.items) ? traceResponse.items : [];
  const eventNames = new Set(items.map((item) => item.eventType));
  const missing = requiredEvents.filter((eventType) => !eventNames.has(eventType));
  if (missing.length > 0) {
    throw new Error(
      `Trace ${traceId} is missing required audit events: ${missing.join(", ")}`
    );
  }
  return items;
}

function findLatestToolTrace(toolExecutions, toolName, preferredKinds = ["success"]) {
  if (!Array.isArray(toolExecutions)) {
    return null;
  }

  for (let index = toolExecutions.length - 1; index >= 0; index -= 1) {
    const entry = toolExecutions[index];
    if (
      entry &&
      entry.toolName === toolName &&
      typeof entry.traceId === "string" &&
      preferredKinds.includes(entry.kind)
    ) {
      return entry.traceId;
    }
  }

  for (let index = toolExecutions.length - 1; index >= 0; index -= 1) {
    const entry = toolExecutions[index];
    if (
      entry &&
      entry.toolName === toolName &&
      typeof entry.traceId === "string" &&
      entry.traceId
    ) {
      return entry.traceId;
    }
  }

  return null;
}

async function executeBackendTool({
  jar,
  backendUrl,
  functionCall,
  confirmationToken = null,
}) {
  const { response, payload } = await fetchJson(
    `${backendUrl}/api/gemini/tools/execute`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        toolName: functionCall.name,
        args: functionCall.args || {},
        functionCallId: functionCall.id || null,
        confirmationToken,
      }),
    },
    jar
  );

  if (response.ok && payload && payload.ok) {
    return {
      kind: "success",
      traceId: payload.traceId || null,
      result: payload.result,
    };
  }

  const errorPayload =
    payload && typeof payload === "object"
      ? payload
      : {
          code: "NETWORK_ERROR",
          message: typeof payload === "string" ? payload : "Unknown tool error.",
        };

  if (
    errorPayload &&
    typeof errorPayload === "object" &&
    errorPayload.code === "CONFIRMATION_REQUIRED" &&
    errorPayload.details &&
    typeof errorPayload.details === "object" &&
    typeof errorPayload.details.confirmationToken === "string"
  ) {
    return {
      kind: "confirmation_required",
      traceId: errorPayload.details.traceId || null,
      confirmationToken: errorPayload.details.confirmationToken,
      summary: errorPayload.details.confirmationSummary || null,
    };
  }

  return {
    kind: "error",
    traceId:
      errorPayload && typeof errorPayload === "object"
        ? errorPayload.traceId || errorPayload.details?.traceId || null
        : null,
    error: {
      ok: false,
      code:
        errorPayload && typeof errorPayload === "object"
          ? errorPayload.code || "GEMINI_TOOL_EXECUTION_FAILED"
          : "GEMINI_TOOL_EXECUTION_FAILED",
      message:
        errorPayload && typeof errorPayload === "object"
          ? errorPayload.message || "Gemini tool execution failed."
          : "Gemini tool execution failed.",
      details:
        errorPayload && typeof errorPayload === "object"
          ? errorPayload.details
          : undefined,
    },
  };
}

async function createLiveSession(jar, backendUrl) {
  const { response, payload } = await fetchJson(
    `${backendUrl}/api/gemini/session`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    },
    jar
  );

  if (!response.ok || !payload || typeof payload.token !== "string") {
    throw new Error(
      payload?.message ||
        `Gemini session request failed with status ${response.status}`
    );
  }

  return payload;
}

async function loadTools(jar, backendUrl) {
  const { response, payload } = await fetchJson(
    `${backendUrl}/api/gemini/tools?bootstrap=${Date.now()}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    },
    jar
  );

  if (!response.ok || !payload || !Array.isArray(payload.tools)) {
    throw new Error(
      payload?.message ||
        `Gemini tools request failed with status ${response.status}`
    );
  }

  return payload;
}

async function loadStatus(jar, backendUrl) {
  const { response, payload } = await fetchJson(
    `${backendUrl}/api/oauth/ebay/status?bootstrap=${Date.now()}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    },
    jar
  );

  if (!response.ok) {
    throw new Error(
      payload?.message || `Auth status failed with status ${response.status}`
    );
  }

  return payload;
}

function printBanner(message) {
  process.stdout.write(`\n=== ${message} ===\n`);
}

async function createHarnessSession(options) {
  const cookie = buildCookie(options);
  if (!cookie) {
    throw new Error("Pass either --session-id or --cookie.");
  }

  const jar = new CookieJar(cookie);
  const authStatus = await loadStatus(jar, options.backendUrl);
  if (!authStatus?.tokenStatus?.connected) {
    throw new Error("Backend session is not connected to eBay.");
  }

  printBanner("Backend Session");
  process.stdout.write(
    `${JSON.stringify(
        {
        connected: authStatus.tokenStatus.connected,
        hasCookie: authStatus.session?.hasCookie,
        sessionIdPrefix: authStatus.authDebug?.sessionIdPrefix || null,
      },
      null,
      2
    )}\n`
  );

  const liveSession = await createLiveSession(jar, options.backendUrl);
  const toolsPayload = await loadTools(jar, options.backendUrl);
  const client = new GoogleGenAI({
    apiKey: liveSession.token,
    apiVersion: liveSession.apiVersion || "v1alpha",
  });

  let closeReason = null;
  let currentDraftId = null;
  let activeTraceId = null;
  let pendingToolCalls = 0;
  let toolCallsObserved = 0;
  let toolResponsesSent = 0;
  let uploadedAssets = [];
  let uploadedPhotoDir = null;
  let attachedAssetIds = new Set();
  const observedToolExecutions = [];
  let setupResolved = false;
  let resolveSetup = () => {};
  const setupPromise = new Promise((resolve, reject) => {
    resolveSetup = resolve;
  });
  let settleTimer = null;
  let currentTurnResolver = null;
  let turnSequence = 0;

  function clearSettleTimer() {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  }

  function resolveCurrentTurn(summary = {}) {
    clearSettleTimer();
    if (currentTurnResolver) {
      const resolve = currentTurnResolver;
      currentTurnResolver = null;
      resolve({
        closeReason,
        currentDraftId,
        traceId: activeTraceId,
        turnSequence,
        ...summary,
      });
    }
  }

  function scheduleTurnResolution() {
    if (!currentTurnResolver || pendingToolCalls > 0 || closeReason) {
      return;
    }
    clearSettleTimer();
    settleTimer = setTimeout(() => {
      resolveCurrentTurn({
        settled: true,
      });
    }, options.idleMs);
  }

  const session = await client.live.connect({
    model: options.model,
    config: {
      responseModalities: [
        options.textResponse ? Modality.TEXT : Modality.AUDIO,
      ],
      ...(options.textResponse
        ? {}
        : {
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Aoede",
                },
              },
            },
          }),
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      tools: toolsPayload.tools,
    },
    callbacks: {
      onopen() {
        process.stdout.write("client.open Connected\n");
      },
      onclose(event) {
        closeReason = event?.reason || null;
        process.stdout.write(
          `server.close ${closeReason ? `reason=${closeReason}` : "closed"}\n`
        );
        void recordLiveEvent(jar, options.backendUrl, {
          eventType: "live_session_closed",
          traceId: activeTraceId,
          draftId: currentDraftId,
          payload: closeReason ? { reason: closeReason } : undefined,
        });
        resolveCurrentTurn({
          closed: true,
        });
      },
      onerror(event) {
        const message =
          event && typeof event.message === "string"
            ? event.message
            : "Unknown live error";
        process.stdout.write(`server.error ${message}\n`);
      },
      onmessage(message) {
        if (message.setupComplete) {
          setupResolved = true;
          process.stdout.write("server.send setupComplete\n");
          void recordLiveEvent(jar, options.backendUrl, {
            eventType: "live_session_started",
            traceId: activeTraceId,
            draftId: currentDraftId,
          });
          resolveSetup();
          return;
        }

        if (message.toolCall) {
          const functionCalls = Array.isArray(message.toolCall.functionCalls)
            ? message.toolCall.functionCalls
            : [];
          clearSettleTimer();
          void (async () => {
            for (const functionCall of functionCalls) {
              pendingToolCalls += 1;
              toolCallsObserved += 1;
              process.stdout.write(
                `tool.call ${functionCall.name || "unknown"} ${JSON.stringify(
                  functionCall.args || {}
                )}\n`
              );
              const normalizedArgs = normalizeLiveToolArgs(
                functionCall.name || "",
                functionCall.args || {},
                currentDraftId
              );
              const outcome = await executeBackendTool({
                jar,
                backendUrl: options.backendUrl,
                functionCall: {
                  ...functionCall,
                  args: normalizedArgs,
                },
              });
              activeTraceId = outcome.traceId || activeTraceId;
              if (activeTraceId) {
                await recordLiveEvent(jar, options.backendUrl, {
                  eventType: "live_tool_call_received",
                  traceId: activeTraceId,
                  draftId: currentDraftId,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name,
                  payload: {
                    rawArgs:
                      functionCall.args && typeof functionCall.args === "object"
                        ? functionCall.args
                        : {},
                  },
                });
              }
              if (outcome.kind === "success") {
                observedToolExecutions.push({
                  turnSequence,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name || null,
                  kind: "success",
                  traceId: activeTraceId || null,
                });
                if (typeof outcome.result?.draftId === "string") {
                  currentDraftId = outcome.result.draftId;
                }
                await recordLiveEvent(jar, options.backendUrl, {
                  eventType: "live_tool_response_send_started",
                  traceId: activeTraceId,
                  draftId: currentDraftId,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name,
                  payload: { responseKind: "success" },
                });
                session.sendToolResponse(
                  buildFunctionResponse(functionCall, {
                    output: outcome.result,
                  })
                );
                await recordLiveEvent(jar, options.backendUrl, {
                  eventType: "live_tool_response_sent",
                  traceId: activeTraceId,
                  draftId: currentDraftId,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name,
                  payload: { responseKind: "success" },
                });
                toolResponsesSent += 1;
                process.stdout.write(
                  `tool.success ${functionCall.name || "unknown"} trace=${
                    activeTraceId || "n/a"
                  }\n`
                );
              } else if (
                outcome.kind === "confirmation_required" &&
                options.autoConfirm
              ) {
                observedToolExecutions.push({
                  turnSequence,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name || null,
                  kind: "confirmation_required",
                  traceId: activeTraceId || null,
                });
                const confirmed = await executeBackendTool({
                  jar,
                  backendUrl: options.backendUrl,
                  functionCall,
                  confirmationToken: outcome.confirmationToken,
                });
                activeTraceId = confirmed.traceId || activeTraceId;
                if (confirmed.kind === "success") {
                  observedToolExecutions.push({
                    turnSequence,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name || null,
                    kind: "success",
                    traceId: activeTraceId || null,
                  });
                  await recordLiveEvent(jar, options.backendUrl, {
                    eventType: "live_tool_response_send_started",
                    traceId: activeTraceId,
                    draftId: currentDraftId,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name,
                    payload: { responseKind: "success" },
                  });
                  session.sendToolResponse(
                    buildFunctionResponse(functionCall, {
                      output: confirmed.result,
                    })
                  );
                  await recordLiveEvent(jar, options.backendUrl, {
                    eventType: "live_tool_response_sent",
                    traceId: activeTraceId,
                    draftId: currentDraftId,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name,
                    payload: { responseKind: "success" },
                  });
                  toolResponsesSent += 1;
                  process.stdout.write(
                    `tool.confirmed ${functionCall.name || "unknown"}\n`
                  );
                } else {
                  observedToolExecutions.push({
                    turnSequence,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name || null,
                    kind:
                      confirmed.kind === "error" ? "error" : "confirmation_aborted",
                    traceId: activeTraceId || null,
                  });
                  const errorPayload =
                    confirmed.kind === "error"
                      ? confirmed.error
                      : {
                          ok: false,
                          code: "CONFIRMATION_ABORTED",
                          message: "Confirmation was not completed.",
                        };
                  await recordLiveEvent(jar, options.backendUrl, {
                    eventType: "live_tool_response_send_started",
                    traceId: activeTraceId,
                    draftId: currentDraftId,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name,
                    payload: {
                      responseKind: "error",
                      code: errorPayload.code,
                    },
                  });
                  session.sendToolResponse(
                    buildFunctionResponse(functionCall, {
                      error: errorPayload,
                    })
                  );
                  await recordLiveEvent(jar, options.backendUrl, {
                    eventType: "live_tool_response_sent",
                    traceId: activeTraceId,
                    draftId: currentDraftId,
                    functionCallId: functionCall.id || null,
                    toolName: functionCall.name,
                    payload: {
                      responseKind: "error",
                      code: errorPayload.code,
                    },
                  });
                  toolResponsesSent += 1;
                }
              } else if (outcome.kind === "confirmation_required") {
                observedToolExecutions.push({
                  turnSequence,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name || null,
                  kind: "confirmation_required",
                  traceId: activeTraceId || null,
                });
                process.stdout.write(
                  `tool.confirmation_required ${
                    functionCall.name || "unknown"
                  }\n`
                );
              } else {
                observedToolExecutions.push({
                  turnSequence,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name || null,
                  kind: "error",
                  traceId: activeTraceId || null,
                  code: outcome.error.code,
                });
                await recordLiveEvent(jar, options.backendUrl, {
                  eventType: "live_tool_response_send_started",
                  traceId: activeTraceId,
                  draftId: currentDraftId,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name,
                  payload: {
                    responseKind: "error",
                    code: outcome.error.code,
                  },
                });
                session.sendToolResponse(
                  buildFunctionResponse(functionCall, {
                    error: outcome.error,
                  })
                );
                await recordLiveEvent(jar, options.backendUrl, {
                  eventType: "live_tool_response_sent",
                  traceId: activeTraceId,
                  draftId: currentDraftId,
                  functionCallId: functionCall.id || null,
                  toolName: functionCall.name,
                  payload: {
                    responseKind: "error",
                    code: outcome.error.code,
                  },
                });
                toolResponsesSent += 1;
                process.stdout.write(
                  `tool.error ${functionCall.name || "unknown"} ${
                    outcome.error.code
                  }\n`
                );
              }
              pendingToolCalls -= 1;
              scheduleTurnResolution();
            }
          })().catch((error) => {
            pendingToolCalls = Math.max(0, pendingToolCalls - 1);
            scheduleTurnResolution();
            process.stderr.write(
              `tool.handler.error ${
                error instanceof Error ? error.message : String(error)
              }\n`
            );
          });
          return;
        }

        if (message.serverContent) {
          const text = extractModelText(message.serverContent);
          if (text) {
            process.stdout.write(`model ${text}\n`);
          }
          if ("turnComplete" in message.serverContent) {
            process.stdout.write("server.turnComplete\n");
            scheduleTurnResolution();
          }
          if ("interrupted" in message.serverContent) {
            process.stdout.write("server.interrupted\n");
            scheduleTurnResolution();
          }
        }
      },
    },
  });

  await setupPromise;

  printBanner("Live Session");
  process.stdout.write(
    `${JSON.stringify(
      {
        model: options.model,
        apiVersion: liveSession.apiVersion || "v1alpha",
        uses: liveSession.uses,
        expireTime: liveSession.expireTime,
      },
      null,
      2
    )}\n`
  );

  if (options.photoDir) {
    uploadedPhotoDir = path.resolve(options.photoDir);
    uploadedAssets = await uploadListingPhotos(jar, options.backendUrl, uploadedPhotoDir);
    printBanner("Uploaded Photos");
    process.stdout.write(
      `${JSON.stringify(
        {
          photoDir: uploadedPhotoDir,
          uploadedCount: uploadedAssets.length,
          assetIds: uploadedAssets.map((asset) => asset.assetId),
        },
        null,
        2
      )}\n`
    );
  }

  return {
    async sendTurn(prompt) {
      if (!prompt || !prompt.trim()) {
        throw new Error("Prompt cannot be empty.");
      }
      if (closeReason) {
        throw new Error(
          `Live session is already closed${closeReason ? `: ${closeReason}` : "."}`
        );
      }

      turnSequence += 1;
      const toolExecutionStartIndex = observedToolExecutions.length;
      clearSettleTimer();
      const turnPromise = new Promise((resolve) => {
        currentTurnResolver = resolve;
      });
      session.sendClientContent({
        turns: [{ text: prompt }],
        turnComplete: true,
      });
      process.stdout.write(`user ${prompt}\n`);

      const timeoutHandle = setTimeout(() => {
        if (currentTurnResolver) {
          process.stdout.write("turn timeout reached\n");
          resolveCurrentTurn({
            timedOut: true,
          });
        }
      }, options.timeoutMs);

      try {
        const turnResult = await turnPromise;
        const turnToolExecutions = observedToolExecutions.slice(
          toolExecutionStartIndex
        );
        if (
          options.autoAttachPhotos &&
          currentDraftId &&
          uploadedAssets.length > 0
        ) {
          const remainingAssets = uploadedAssets.filter(
            (asset) => !attachedAssetIds.has(asset.assetId)
          );
          if (remainingAssets.length > 0) {
            const attachResult = await attachUploadedPhotos({
              jar,
              backendUrl: options.backendUrl,
              draftId: currentDraftId,
              uploadedAssets: remainingAssets,
            });
            remainingAssets.forEach((asset) => attachedAssetIds.add(asset.assetId));
            process.stdout.write(
              `media.attach draft=${currentDraftId} assets=${remainingAssets.length}\n`
            );
            return {
              ...turnResult,
              toolExecutions: turnToolExecutions,
              attachedPhotos: {
                draftId: currentDraftId,
                count: remainingAssets.length,
                photoUrls: attachResult?.photos || [],
              },
            };
          }
        }
        return {
          ...turnResult,
          toolExecutions: turnToolExecutions,
        };
      } finally {
        clearTimeout(timeoutHandle);
      }
    },
    close() {
      clearSettleTimer();
      session.close();
    },
    summary() {
      return {
        closeReason,
        currentDraftId,
        traceId: activeTraceId,
        setupResolved,
        turnSequence,
        uploadedPhotoDir,
        uploadedAssets: uploadedAssets.map((asset) => ({
          assetId: asset.assetId,
          url: asset.url,
        })),
        attachedAssetIds: [...attachedAssetIds],
        toolCallsObserved,
        toolResponsesSent,
        toolExecutions: observedToolExecutions.slice(),
      };
    },
    jar,
    backendUrl: options.backendUrl,
  };
}

async function runSingleTurn(options) {
  const harness = await createHarnessSession(options);
  const result = await harness.sendTurn(options.prompt);
  harness.close();
  return {
    ...harness.summary(),
    ...result,
  };
}

async function runInteractive(options) {
  const harness = await createHarnessSession(options);
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const ask = (prompt) =>
    new Promise((resolve) => {
      rl.question(prompt, resolve);
    });

  while (true) {
    const answer = await ask("live> ");
    const prompt = typeof answer === "string" ? answer.trim() : "";
    if (!prompt || prompt === "/exit" || prompt === "/quit") {
      harness.close();
      rl.close();
      return;
    }
    const turnSummary = await harness.sendTurn(prompt);
    printBanner("Turn Summary");
    process.stdout.write(`${JSON.stringify(turnSummary, null, 2)}\n`);
    if (turnSummary.closed) {
      rl.close();
      return;
    }
  }
}

function appendPhase(phases, name, status, details = {}) {
  phases.push({
    name,
    status,
    ...details,
  });
}

async function openHarnessWithFirstTurnRetry(options, prompt) {
  const attempts = [];
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const harness = await createHarnessSession(options);
    const turnResult = await harness.sendTurn(prompt);
    const snapshot = harness.summary();
    attempts.push({
      attempt,
      closeReason: turnResult.closeReason || null,
      toolCallsObserved: snapshot.toolCallsObserved,
      traceId: turnResult.traceId || snapshot.traceId || null,
    });

    const failedBeforeFirstTool =
      Boolean(turnResult.closed) && snapshot.toolCallsObserved === 0;
    if (!failedBeforeFirstTool) {
      return { harness, turnResult, snapshot, attempts };
    }

    harness.close();
    if (attempt === 2) {
      throw new Error(
        `Live session closed before first tool call twice: ${turnResult.closeReason || "unknown"}`
      );
    }
  }

  throw new Error("Failed to open a usable live session.");
}

async function runPublishFlowScenario(options) {
  const config = buildScenarioConfig(options);
  const phases = [];
  const startPrompt = `I want to sell ${config.itemTitle}. Create the draft and use backend tools immediately.`;
  const { harness, turnResult, snapshot, attempts } =
    await openHarnessWithFirstTurnRetry(options, startPrompt);

  appendPhase(phases, "connect_and_start", "passed", {
    attempts,
    turn: turnResult,
    harness: snapshot,
  });

  const draftId = requireCondition(
    snapshot.currentDraftId || turnResult.currentDraftId,
    "Live agent did not produce a draftId in the start phase."
  );
  const draftAfterStart = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  if (options.photoDir && (draftAfterStart.draft?.photos || []).length === 0) {
    throw new Error("Uploaded photos were not attached to the draft.");
  }
  appendPhase(phases, "draft_created", "passed", {
    draft: summarizeDraft(draftAfterStart),
  });

  const factsPrompt = `Submit these facts for draft ${draftId}: ${config.factsText}. Then request the publish review.`;
  const factsTurn = await harness.sendTurn(factsPrompt);
  appendPhase(phases, "facts_submitted", "passed", {
    turn: factsTurn,
    harness: harness.summary(),
  });

  let draftAfterFacts = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  if (!draftAfterFacts.draft?.categoryId) {
    throw new Error("Draft is still missing categoryId after facts submission.");
  }
  if (
    config.expectedCategoryId &&
    draftAfterFacts.draft?.categoryId !== config.expectedCategoryId
  ) {
    throw new Error(
      `Draft categoryId ${draftAfterFacts.draft?.categoryId} did not match expected ${config.expectedCategoryId}.`
    );
  }

  if (!draftAfterFacts.validation?.valid || draftAfterFacts.validation?.recommendedStatus !== "ready") {
    const reviewTurn = await harness.sendTurn("Show me the publish review.");
    appendPhase(phases, "review_requested", "passed", {
      turn: reviewTurn,
      harness: harness.summary(),
    });
    draftAfterFacts = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  } else {
    appendPhase(phases, "review_requested", "passed", {
      skipped: true,
      reason: "Draft was already ready after facts submission.",
    });
  }

  if (!draftAfterFacts.validation?.valid || draftAfterFacts.validation?.recommendedStatus !== "ready") {
    throw new Error(
      `Draft did not reach ready state. Missing fields: ${JSON.stringify(
        draftAfterFacts.validation?.missingFields || []
      )}; missing aspects: ${JSON.stringify(
        draftAfterFacts.validation?.missingAspectNames || []
      )}`
    );
  }

  appendPhase(phases, "review_ready", "passed", {
    draft: summarizeDraft(draftAfterFacts),
  });

  const publishTurn = await harness.sendTurn("Publish it.");
  const publishSnapshot = harness.summary();
  appendPhase(phases, "publish_requested", "passed", {
    turn: publishTurn,
    harness: publishSnapshot,
  });

  const draftAfterPublish = await fetchDraftRecord(
    harness.jar,
    harness.backendUrl,
    draftId
  );
  if (draftAfterPublish.status !== "published" || !draftAfterPublish.offerId) {
    throw new Error("Draft did not reach published state after publish turn.");
  }

  const publishTrace = requireCondition(
    publishTurn.traceId || publishSnapshot.traceId,
    "Publish phase did not expose a traceId."
  );
  const publishTraceResponse = await fetchAgentTrace(
    harness.jar,
    harness.backendUrl,
    publishTrace
  );
  ensureTraceEvents(publishTraceResponse, publishTrace, [
    "tool_requested",
    "tool_input_validated",
    "tool_confirmation_required",
    "tool_confirmation_used",
    "tool_succeeded",
  ]);

  const listingDetails = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: draftAfterPublish.offerId,
  });
  appendPhase(phases, "published", "passed", {
    draft: summarizeDraft(draftAfterPublish),
    listing: {
      offerId: listingDetails.offerId,
      listingId: listingDetails.listingId,
      status: listingDetails.status,
      price: listingDetails.price,
    },
    traceId: publishTrace,
  });

  harness.close();

  return {
    scenario: "publish-flow",
    success: true,
    draftId,
    offerId: draftAfterPublish.offerId,
    listingId: draftAfterPublish.listingId,
    photoCount: Array.isArray(draftAfterPublish.draft?.photos)
      ? draftAfterPublish.draft.photos.length
      : 0,
    traces: phases
      .map((phase) => phase.traceId || phase.turn?.traceId || null)
      .filter(Boolean),
    phases,
  };
}

async function resolveContinuationDraftId(jar, backendUrl, options, fallbackOfferId = null) {
  if (options.draftId) {
    return options.draftId;
  }
  const targetOfferId = options.offerId || fallbackOfferId;
  if (!targetOfferId) {
    throw new Error("A draftId or offerId is required to continue an existing listing.");
  }
  const drafts = await fetchDraftList(jar, backendUrl);
  const items = Array.isArray(drafts?.items) ? drafts.items : [];
  const match = items.find((item) => item.offerId === targetOfferId);
  if (!match?.draftId) {
    throw new Error(`Could not resolve a draftId for offer ${targetOfferId}.`);
  }
  return match.draftId;
}

async function runReviseFlowScenario(options, fallback = {}) {
  const jar = new CookieJar(buildCookie(options));
  await loadStatus(jar, options.backendUrl);
  const draftId = await resolveContinuationDraftId(
    jar,
    options.backendUrl,
    options,
    fallback.offerId || null
  );
  const config = buildScenarioConfig(options);
  const phases = [];
  const revisePrompt = `Continue draft ${draftId}. ${config.reviseText} Use apply_listing_edit and prepare the live listing update for confirmation.`;
  const { harness, turnResult, snapshot, attempts } =
    await openHarnessWithFirstTurnRetry(options, revisePrompt);

  appendPhase(phases, "revise_requested", "passed", {
    attempts,
    turn: turnResult,
    harness: snapshot,
  });

  const draftAfterEdit = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  appendPhase(phases, "draft_updated", "passed", {
    draft: summarizeDraft(draftAfterEdit),
  });

  const confirmPrompt = `Continue draft ${draftId}. The user explicitly confirms applying the change to the live listing now. Call confirm_publish_listing with draftId ${draftId} and confirmed true now.`;
  const confirmTurn = await harness.sendTurn(confirmPrompt);
  const confirmSnapshot = harness.summary();
  const traceId = requireCondition(
    findLatestToolTrace(confirmTurn.toolExecutions, "confirm_publish_listing", [
      "success",
      "confirmation_required",
    ]) ||
      confirmTurn.traceId ||
      findLatestToolTrace(confirmSnapshot.toolExecutions, "confirm_publish_listing", [
        "success",
        "confirmation_required",
      ]) ||
      confirmSnapshot.traceId,
    "Revise confirmation did not expose a traceId."
  );
  const traceResponse = await fetchAgentTrace(harness.jar, harness.backendUrl, traceId);
  ensureTraceEvents(traceResponse, traceId, [
    "live_tool_call_received",
    "tool_requested",
    "tool_input_validated",
    "tool_confirmation_required",
    "tool_confirmation_used",
    "live_tool_response_sent",
  ]);

  const refreshedDraft = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  const listingDetails = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: refreshedDraft.offerId || fallback.offerId || options.offerId,
  });
  const expectedPrice = extractFirstNumber(config.reviseText);
  if (
    expectedPrice !== null &&
    typeof listingDetails.draft?.price === "number" &&
    listingDetails.draft.price !== expectedPrice
  ) {
    throw new Error(
      `Revised listing price ${listingDetails.draft.price} did not match expected ${expectedPrice}.`
    );
  }

  harness.close();

  return {
    scenario: "revise-flow",
    success: true,
    draftId,
    offerId: refreshedDraft.offerId || fallback.offerId || options.offerId || null,
    listingId: refreshedDraft.listingId || listingDetails.listingId || null,
    revised: true,
    traceId,
    phases: [
      ...phases,
      {
        name: "revised",
        status: "passed",
        listing: {
          offerId: listingDetails.offerId,
          listingId: listingDetails.listingId,
          status: listingDetails.status,
          price: listingDetails.price,
        },
      },
    ],
  };
}

async function runEndFlowScenario(options, fallback = {}) {
  const jar = new CookieJar(buildCookie(options));
  await loadStatus(jar, options.backendUrl);
  const draftId = await resolveContinuationDraftId(
    jar,
    options.backendUrl,
    options,
    fallback.offerId || null
  );
  const phases = [];
  const endPrompt = `Continue draft ${draftId}. The user wants to end this listing now. Use apply_listing_edit and prepare the listing withdrawal for confirmation.`;
  const explicitEndPrompt = `Continue draft ${draftId}. This is a published live listing. The user wants to end this listing now. Call apply_listing_edit with editText exactly "End this listing now." Do not use editFacts. Then prepare the listing withdrawal for confirmation.`;
  const { harness, turnResult, snapshot, attempts } =
    await openHarnessWithFirstTurnRetry(options, explicitEndPrompt);

  appendPhase(phases, "end_requested", "passed", {
    attempts,
    turn: turnResult,
    harness: snapshot,
  });

  const confirmPrompt = `Continue draft ${draftId}. The user explicitly confirms ending this listing now. Call confirm_publish_listing with draftId ${draftId} and confirmed true now.`;
  const confirmTurn = await harness.sendTurn(confirmPrompt);
  const confirmSnapshot = harness.summary();
  const traceId = requireCondition(
    findLatestToolTrace(confirmTurn.toolExecutions, "confirm_publish_listing", [
      "success",
      "confirmation_required",
    ]) ||
      confirmTurn.traceId ||
      findLatestToolTrace(confirmSnapshot.toolExecutions, "confirm_publish_listing", [
        "success",
        "confirmation_required",
      ]) ||
      confirmSnapshot.traceId,
    "End confirmation did not expose a traceId."
  );
  const traceResponse = await fetchAgentTrace(harness.jar, harness.backendUrl, traceId);
  ensureTraceEvents(traceResponse, traceId, [
    "live_tool_call_received",
    "tool_requested",
    "tool_input_validated",
    "tool_confirmation_required",
    "tool_confirmation_used",
    "live_tool_response_sent",
  ]);

  const refreshedDraft = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  const listingDetails = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: refreshedDraft.offerId || fallback.offerId || options.offerId,
  });
  if (String(listingDetails.status || "").toUpperCase() === "PUBLISHED") {
    throw new Error("Listing still appears published after end confirmation.");
  }

  harness.close();

  return {
    scenario: "end-flow",
    success: true,
    draftId,
    offerId: refreshedDraft.offerId || fallback.offerId || options.offerId || null,
    listingId: refreshedDraft.listingId || listingDetails.listingId || null,
    ended: true,
    traceId,
    phases: [
      ...phases,
      {
        name: "ended",
        status: "passed",
        listing: {
          offerId: listingDetails.offerId,
          listingId: listingDetails.listingId,
          status: listingDetails.status,
        },
      },
    ],
  };
}

async function runFullSellerLoopScenario(options) {
  const config = buildScenarioConfig(options);
  const phases = [];
  const startPrompt = `I want to sell ${config.itemTitle}. Create the draft and use backend tools immediately.`;
  const { harness, turnResult: startTurn, snapshot: startSnapshot, attempts } =
    await openHarnessWithFirstTurnRetry(
      {
        ...options,
        autoConfirm: true,
      },
      startPrompt
    );

  const startTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: startTurn,
    harnessSnapshot: startSnapshot,
    toolName: "start_or_continue_listing",
    phaseName: "start",
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });

  const draftId = requireCondition(
    startSnapshot.currentDraftId || startTurn.currentDraftId,
    "Live agent did not produce a draftId in the start phase."
  );
  appendPhase(phases, "connect", "passed", {
    attempts,
  });
  appendPhase(phases, "start", "passed", {
    draftId,
    traceId: startTraceId,
  });

  const draftAfterStart = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  const attachedPhotoCount = Array.isArray(draftAfterStart.draft?.photos)
    ? draftAfterStart.draft.photos.length
    : 0;
  if (options.photoDir && attachedPhotoCount === 0) {
    throw new Error("Uploaded photos were not attached to the draft.");
  }
  appendPhase(phases, "attach", "passed", {
    draftId,
    photoCount: attachedPhotoCount,
  });

  const factsPrompt = `Submit these facts for draft ${draftId}: ${config.factsText}. Use submit_listing_facts immediately and rely on backend tools for category and required specifics.`;
  const factsTurn = await harness.sendTurn(factsPrompt);
  const factsSnapshot = harness.summary();
  const factsTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: factsTurn,
    harnessSnapshot: factsSnapshot,
    toolName: "submit_listing_facts",
    phaseName: "facts",
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  let draftAfterFacts = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  if (!draftAfterFacts.draft?.categoryId) {
    throw new Error("Draft is still missing categoryId after facts submission.");
  }
  if (
    config.expectedCategoryId &&
    draftAfterFacts.draft?.categoryId !== config.expectedCategoryId
  ) {
    throw new Error(
      `Draft categoryId ${draftAfterFacts.draft?.categoryId} did not match expected ${config.expectedCategoryId}.`
    );
  }
  appendPhase(phases, "facts", "passed", {
    draftId,
    traceId: factsTraceId,
    draft: summarizeDraft(draftAfterFacts),
  });

  const reviewTurn = await harness.sendTurn(
    `Show me the publish review for draft ${draftId}. Use request_publish_review now.`
  );
  const reviewSnapshot = harness.summary();
  const reviewTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: reviewTurn,
    harnessSnapshot: reviewSnapshot,
    toolName: "request_publish_review",
    phaseName: "review",
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  draftAfterFacts = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  if (
    !draftAfterFacts.validation?.valid ||
    draftAfterFacts.validation?.recommendedStatus !== "ready"
  ) {
    throw new Error(
      `Draft did not reach ready state. Missing fields: ${JSON.stringify(
        draftAfterFacts.validation?.missingFields || []
      )}; missing aspects: ${JSON.stringify(
        draftAfterFacts.validation?.missingAspectNames || []
      )}`
    );
  }
  appendPhase(phases, "review", "passed", {
    draftId,
    traceId: reviewTraceId,
    draft: summarizeDraft(draftAfterFacts),
  });

  const publishTurn = await harness.sendTurn(
    `Publish draft ${draftId} now. Use confirm_publish_listing with draftId ${draftId} and confirmed true when confirmation is required.`
  );
  const publishSnapshot = harness.summary();
  const publishTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: publishTurn,
    harnessSnapshot: publishSnapshot,
    toolName: "confirm_publish_listing",
    phaseName: "publish",
    preferredKinds: ["success", "confirmation_required"],
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_confirmation_required",
      "tool_confirmation_used",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  const publishedDraft = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  if (publishedDraft.status !== "published" || !publishedDraft.offerId) {
    throw new Error("Draft did not reach published state after publish turn.");
  }
  appendPhase(phases, "publish", "passed", {
    draftId,
    traceId: publishTraceId,
    draft: summarizeDraft(publishedDraft),
  });

  const publishedListing = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: publishedDraft.offerId,
  });
  appendPhase(phases, "inspect", "passed", {
    listing: {
      offerId: publishedListing.offerId,
      listingId: publishedListing.listingId,
      status: publishedListing.status,
      price: publishedListing.price,
    },
  });

  const revisePrompt = `Continue draft ${draftId}. This listing is already published. ${config.reviseText} Call apply_listing_edit with editText exactly "${config.reviseText}" now. Do not call start_or_continue_listing. Do not call request_publish_review. After apply_listing_edit succeeds, stop and wait for explicit confirmation.`;
  const reviseTurn = await harness.sendTurn(revisePrompt);
  const reviseSnapshot = harness.summary();
  const reviseTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: reviseTurn,
    harnessSnapshot: reviseSnapshot,
    toolName: "apply_listing_edit",
    phaseName: "revise",
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  appendPhase(phases, "revise", "passed", {
    draftId,
    traceId: reviseTraceId,
  });

  const reviseConfirmTurn = await harness.sendTurn(
    `Continue draft ${draftId}. The user explicitly confirms applying the change to the live listing now. Call confirm_publish_listing with draftId ${draftId} and confirmed true now.`
  );
  const reviseConfirmSnapshot = harness.summary();
  const reviseConfirmTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: reviseConfirmTurn,
    harnessSnapshot: reviseConfirmSnapshot,
    toolName: "confirm_publish_listing",
    phaseName: "revise_confirm",
    preferredKinds: ["success", "confirmation_required"],
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_confirmation_required",
      "tool_confirmation_used",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  const revisedDraft = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  const revisedListing = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: revisedDraft.offerId || publishedDraft.offerId,
  });
  const expectedPrice = extractFirstNumber(config.reviseText);
  if (
    expectedPrice !== null &&
    typeof revisedListing.draft?.price === "number" &&
    revisedListing.draft.price !== expectedPrice
  ) {
    throw new Error(
      `Revised listing price ${revisedListing.draft.price} did not match expected ${expectedPrice}.`
    );
  }
  appendPhase(phases, "inspect revised listing", "passed", {
    traceId: reviseConfirmTraceId,
    listing: {
      offerId: revisedListing.offerId,
      listingId: revisedListing.listingId,
      status: revisedListing.status,
      price: revisedListing.price,
    },
  });

  const endTurn = await harness.sendTurn(
    `Continue draft ${draftId}. This listing is already published and the user wants to end it now. Call apply_listing_edit with editText exactly "End this listing now." Do not use editFacts. Do not call start_or_continue_listing. Do not call request_publish_review. After apply_listing_edit succeeds, stop and wait for explicit confirmation.`
  );
  const endSnapshot = harness.summary();
  const endTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: endTurn,
    harnessSnapshot: endSnapshot,
    toolName: "apply_listing_edit",
    phaseName: "end",
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  appendPhase(phases, "end", "passed", {
    draftId,
    traceId: endTraceId,
  });

  const endConfirmTurn = await harness.sendTurn(
    `Continue draft ${draftId}. The user explicitly confirms ending this listing now. Call confirm_publish_listing with draftId ${draftId} and confirmed true now.`
  );
  const endConfirmSnapshot = harness.summary();
  const endConfirmTraceId = await verifyToolPhaseTrace({
    jar: harness.jar,
    backendUrl: harness.backendUrl,
    turnResult: endConfirmTurn,
    harnessSnapshot: endConfirmSnapshot,
    toolName: "confirm_publish_listing",
    phaseName: "end_confirm",
    preferredKinds: ["success", "confirmation_required"],
    requiredEvents: [
      "live_tool_call_received",
      "tool_requested",
      "tool_input_validated",
      "tool_confirmation_required",
      "tool_confirmation_used",
      "tool_succeeded",
      "live_tool_response_sent",
    ],
  });
  const endedDraft = await fetchDraftRecord(harness.jar, harness.backendUrl, draftId);
  const endedListing = await fetchListingDetails(harness.jar, harness.backendUrl, {
    offerId: endedDraft.offerId || publishedDraft.offerId,
  });
  if (String(endedListing.status || "").toUpperCase() === "PUBLISHED") {
    throw new Error("Listing still appears published after end confirmation.");
  }
  appendPhase(phases, "inspect ended listing", "passed", {
    traceId: endConfirmTraceId,
    listing: {
      offerId: endedListing.offerId,
      listingId: endedListing.listingId,
      status: endedListing.status,
    },
  });

  harness.close();

  return {
    scenario: "full-seller-loop",
    success: true,
    draftId,
    offerId: endedDraft.offerId || publishedDraft.offerId || null,
    listingId:
      endedDraft.listingId || revisedDraft.listingId || publishedDraft.listingId || null,
    photoCount: Array.isArray(endedDraft.draft?.photos)
      ? endedDraft.draft.photos.length
      : attachedPhotoCount,
    revised: true,
    ended: true,
    traces: phases.map((phase) => phase.traceId).filter(Boolean),
    phases,
  };
}

async function runScenario(options) {
  if (options.dryRun) {
    return {
      scenario: options.scenario,
      success: true,
      dryRun: true,
      config: buildScenarioConfig(options),
    };
  }

  if (options.scenario === "publish-flow") {
    return runPublishFlowScenario({
      ...options,
      autoConfirm: true,
    });
  }
  if (options.scenario === "full-seller-loop") {
    return runFullSellerLoopScenario(options);
  }
  if (options.scenario === "revise-flow") {
    return runReviseFlowScenario({
      ...options,
      autoConfirm: true,
    });
  }
  if (options.scenario === "end-flow") {
    return runEndFlowScenario({
      ...options,
      autoConfirm: true,
    });
  }

  throw new Error(`Unsupported scenario '${options.scenario}'.`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.scenario) {
    try {
      const summary = await runScenario(options);
      await writeSummaryFile(options.summaryFile, summary);
      printBanner("Scenario Summary");
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (!summary.success) {
        process.exit(1);
      }
      return;
    } catch (error) {
      const failureSummary = {
        scenario: options.scenario,
        success: false,
        error:
          error instanceof Error
            ? {
                message: error.message,
                stack: error.stack || null,
              }
            : {
                message: String(error),
                stack: null,
              },
      };
      await writeSummaryFile(options.summaryFile, failureSummary);
      throw error;
    }
  }
  if (options.interactive) {
    await runInteractive(options);
    return;
  }
  if (!options.prompt) {
    throw new Error("Pass --prompt for single-turn mode or --interactive.");
  }
  const summary = await runSingleTurn(options);
  printBanner("Summary");
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack || error.message : String(error)}\n`
  );
  process.exit(1);
});
