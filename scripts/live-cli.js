#!/usr/bin/env node

require("dotenv-flow").config();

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
  'You are a live eBay listing assistant. Backend tools and backend planning are authoritative. Use only these high-level tools: start_or_continue_listing, submit_listing_facts, request_publish_review, apply_listing_edit, and confirm_publish_listing. Do not try to manage low-level draft lifecycle yourself. After the user starts a listing, act aggressively by using the high-level tools so the backend can normalize facts, run safe actions, and ask only for genuinely missing information. When you already know listing facts, prefer sending them through submit_listing_facts immediately. factsText may be plain text, and if you already know structured fields you may include them in facts, such as title, description, categoryId, condition, price, and itemSpecifics. Never send an empty tool call if you already know the intent or facts. Never claim that a tool was used, a draft was created, a review is ready, or a listing was published unless that result has already been confirmed by a backend tool response in this conversation turn. Do not narrate planned tool usage as if it already happened. When the draft is ready, tell the user exactly: "Your draft is ready. You can publish it or edit it." Never assume a publish completed until the confirmation flow succeeds.';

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

async function runSingleTurn(options) {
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
  let lastActivityAt = Date.now();
  let promptSent = false;
  let currentDraftId = null;
  let activeTraceId = null;
  let pendingToolCalls = 0;
  let setupResolved = false;
  let resolveSetup = () => {};
  let rejectSetup = () => {};
  const setupPromise = new Promise((resolve, reject) => {
    resolveSetup = resolve;
    rejectSetup = reject;
  });
  let finishRun = () => {};
  const runPromise = new Promise((resolve) => {
    finishRun = resolve;
  });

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
        lastActivityAt = Date.now();
      },
      onclose(event) {
        closeReason = event?.reason || null;
        process.stdout.write(
          `server.close ${closeReason ? `reason=${closeReason}` : "closed"}\n`
        );
        lastActivityAt = Date.now();
        void recordLiveEvent(jar, options.backendUrl, {
          eventType: "live_session_closed",
          traceId: activeTraceId,
          draftId: currentDraftId,
          payload: closeReason ? { reason: closeReason } : undefined,
        });
        finishRun();
      },
      onerror(event) {
        const message =
          event && typeof event.message === "string"
            ? event.message
            : "Unknown live error";
        process.stdout.write(`server.error ${message}\n`);
        lastActivityAt = Date.now();
      },
      onmessage(message) {
        lastActivityAt = Date.now();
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
          void (async () => {
            for (const functionCall of functionCalls) {
              pendingToolCalls += 1;
              process.stdout.write(
                `tool.call ${functionCall.name || "unknown"} ${JSON.stringify(
                  functionCall.args || {}
                )}\n`
              );
              const outcome = await executeBackendTool({
                jar,
                backendUrl: options.backendUrl,
                functionCall,
              });
              activeTraceId = outcome.traceId || activeTraceId;
              if (outcome.kind === "success") {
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
                process.stdout.write(
                  `tool.success ${functionCall.name || "unknown"} trace=${
                    activeTraceId || "n/a"
                  }\n`
                );
              } else if (
                outcome.kind === "confirmation_required" &&
                options.autoConfirm
              ) {
                const confirmed = await executeBackendTool({
                  jar,
                  backendUrl: options.backendUrl,
                  functionCall,
                  confirmationToken: outcome.confirmationToken,
                });
                activeTraceId = confirmed.traceId || activeTraceId;
                if (confirmed.kind === "success") {
                  session.sendToolResponse(
                    buildFunctionResponse(functionCall, {
                      output: confirmed.result,
                    })
                  );
                  process.stdout.write(
                    `tool.confirmed ${functionCall.name || "unknown"}\n`
                  );
                } else {
                  session.sendToolResponse(
                    buildFunctionResponse(functionCall, {
                      error:
                        confirmed.kind === "error"
                          ? confirmed.error
                          : {
                              ok: false,
                              code: "CONFIRMATION_ABORTED",
                              message: "Confirmation was not completed.",
                            },
                    })
                  );
                }
              } else if (outcome.kind === "confirmation_required") {
                process.stdout.write(
                  `tool.confirmation_required ${
                    functionCall.name || "unknown"
                  }\n`
                );
              } else {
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
                process.stdout.write(
                  `tool.error ${functionCall.name || "unknown"} ${
                    outcome.error.code
                  }\n`
                );
              }
              pendingToolCalls -= 1;
              lastActivityAt = Date.now();
            }
          })().catch((error) => {
            pendingToolCalls = Math.max(0, pendingToolCalls - 1);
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
          }
          if ("interrupted" in message.serverContent) {
            process.stdout.write("server.interrupted\n");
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

  session.sendClientContent({
    turns: [{ text: options.prompt }],
    turnComplete: true,
  });
  promptSent = true;
  lastActivityAt = Date.now();
  process.stdout.write(`user ${options.prompt}\n`);

  const idleCheck = setInterval(() => {
    if (!promptSent) {
      return;
    }
    const idleFor = Date.now() - lastActivityAt;
    if (pendingToolCalls === 0 && idleFor >= options.idleMs) {
      clearInterval(idleCheck);
      session.close();
      finishRun();
    }
  }, 500);

  const timeoutHandle = setTimeout(() => {
    clearInterval(idleCheck);
    process.stdout.write("timeout reached, closing session\n");
    session.close();
    finishRun();
  }, options.timeoutMs);

  await runPromise;
  clearInterval(idleCheck);
  clearTimeout(timeoutHandle);

  return {
    closeReason,
    currentDraftId,
    traceId: activeTraceId,
    setupResolved,
  };
}

async function runInteractive(options) {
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
      rl.close();
      return;
    }
    await runSingleTurn({
      ...options,
      prompt,
    });
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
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
