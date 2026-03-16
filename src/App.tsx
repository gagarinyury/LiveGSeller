/**
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useEffect, useRef, useState } from "react";
import "./App.scss";
import { LiveAPIProvider } from "./contexts/LiveAPIContext";
import SidePanel from "./components/side-panel/SidePanel";
import ControlTray from "./components/control-tray/ControlTray";
import ListingWorkspace from "./components/listing-workspace/ListingWorkspace";
import AuthGate from "./components/auth-gate/AuthGate";
import OnboardingScreen, {
  OnboardingDefaults,
} from "./components/onboarding-screen/OnboardingScreen";
import cn from "classnames";
import { LiveClientOptions } from "./types";
import {
  AUTH_DEBUG_ENABLED,
  BACKEND_URL,
  GEMINI_API_VERSION,
} from "./lib/app-config";

type GeminiSessionResponse = {
  token: string;
  apiVersion?: string;
  message?: string;
};

type AuthStatusResponse = {
  code?: string;
  tokenStatus?: {
    connected?: boolean;
    hasSession?: boolean;
  };
  session?: {
    hasCookie?: boolean;
  };
  authDebug?: {
    authTraceId?: string | null;
    hasIncomingCookie?: boolean;
    hasSessionRecord?: boolean;
    sessionIdPrefix?: string | null;
    storageDriver?: string;
  };
  message?: string;
};

type OnboardingStatusResponse = {
  code?: string;
  connected?: boolean;
  completed?: boolean;
  defaultsPresent?: boolean;
  ebayReadiness?: {
    hasMerchantLocation?: boolean;
    hasPaymentPolicy?: boolean;
    hasReturnPolicy?: boolean;
    hasFulfillmentPolicy?: boolean;
    warnings?: string[];
  };
  message?: string;
};

type OnboardingDefaultsResponse = {
  code?: string;
  defaults?: OnboardingDefaults | null;
  completed?: boolean;
  message?: string;
};

export type UploadedMediaAsset = {
  assetId: string;
  draftId?: string | null;
  assetName: string;
  url: string;
  mimeType: string;
  contentLength?: number | null;
  originalFileName?: string | null;
  updatedAt: string;
  createdAt: string;
};

const AUTH_TRACE_QUERY_PARAM = "auth_trace";
const AUTH_CALLBACK_QUERY_PARAM = "auth_callback";

function getAuthCallbackContext() {
  if (typeof window === "undefined") {
    return {
      authTraceId: null,
      cameFromOauthCallback: false,
      returnToUrl: BACKEND_URL,
    };
  }

  const url = new URL(window.location.href);
  const authTraceId = url.searchParams.get(AUTH_TRACE_QUERY_PARAM);
  const cameFromOauthCallback =
    url.searchParams.get(AUTH_CALLBACK_QUERY_PARAM) === "1";

  url.searchParams.delete(AUTH_TRACE_QUERY_PARAM);
  url.searchParams.delete(AUTH_CALLBACK_QUERY_PARAM);

  return {
    authTraceId,
    cameFromOauthCallback,
    returnToUrl: url.toString(),
  };
}

function clearAuthCallbackContext() {
  if (typeof window === "undefined") {
    return;
  }

  const url = new URL(window.location.href);
  if (
    !url.searchParams.has(AUTH_TRACE_QUERY_PARAM) &&
    !url.searchParams.has(AUTH_CALLBACK_QUERY_PARAM)
  ) {
    return;
  }

  url.searchParams.delete(AUTH_TRACE_QUERY_PARAM);
  url.searchParams.delete(AUTH_CALLBACK_QUERY_PARAM);
  window.history.replaceState({}, "", url.toString());
}

function logAuthBootstrapDebugEvent(event: Record<string, unknown>) {
  if (!AUTH_DEBUG_ENABLED) {
    return;
  }

  console.info(
    JSON.stringify({
      kind: "auth_bootstrap_debug",
      ...event,
    })
  );
}

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [capturedAssets, setCapturedAssets] = useState<UploadedMediaAsset[]>([]);
  const [apiOptions, setApiOptions] = useState<LiveClientOptions | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [bootstrapVersion, setBootstrapVersion] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [onboardingDefaults, setOnboardingDefaults] =
    useState<OnboardingDefaults | null>(null);
  const [onboardingReadiness, setOnboardingReadiness] = useState<{
    hasMerchantLocation?: boolean;
    hasPaymentPolicy?: boolean;
    hasReturnPolicy?: boolean;
    hasFulfillmentPolicy?: boolean;
    warnings?: string[];
  } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);

  const bootstrapNonceRef = useRef<string>(`${Date.now()}`);

  useEffect(() => {
    let cancelled = false;

    async function requestGeminiSession() {
      const response = await fetch(`${BACKEND_URL}/api/gemini/session`, {
        method: "POST",
        credentials: "include",
      });
      const payload = (await response.json()) as GeminiSessionResponse;

      if (!response.ok || !("token" in payload)) {
        if (response.status === 412) {
          return null;
        }
        throw new Error(
          payload.message ||
            `Gemini session request failed with status ${response.status}`
        );
      }

      return {
        apiKey: payload.token,
        apiVersion: payload.apiVersion || GEMINI_API_VERSION,
      } satisfies LiveClientOptions;
    }

    async function bootstrap() {
      try {
        setAuthError(null);
        const bootstrapNonce = bootstrapNonceRef.current;
        const authContext = getAuthCallbackContext();
        const statusUrl = new URL(`${BACKEND_URL}/api/oauth/ebay/status`);
        statusUrl.searchParams.set("bootstrap", bootstrapNonce);
        if (authContext.authTraceId) {
          statusUrl.searchParams.set(AUTH_TRACE_QUERY_PARAM, authContext.authTraceId);
        }

        const statusResponse = await fetch(statusUrl.toString(), {
          credentials: "include",
          cache: "no-store",
        });
        const statusPayload = (await statusResponse.json()) as AuthStatusResponse;
        const hasCookie = Boolean(statusPayload.session?.hasCookie);

        logAuthBootstrapDebugEvent({
          authTraceId: authContext.authTraceId,
          backendUrl: BACKEND_URL,
          frontendOrigin:
            typeof window === "undefined" ? null : window.location.origin,
          cameFromOauthCallback: authContext.cameFromOauthCallback,
          httpStatus: statusResponse.status,
          statusHasCookie: hasCookie,
          tokenConnected: Boolean(statusPayload.tokenStatus?.connected),
          backendDebug: statusPayload.authDebug || null,
        });

        if (!statusResponse.ok) {
          throw new Error(
            statusPayload.message ||
              `Auth status request failed with status ${statusResponse.status}`
          );
        }

        const connected = Boolean(statusPayload.tokenStatus?.connected);

        if (!connected) {
          if (!cancelled) {
            setApiOptions(null);
            setIsConnected(false);
            setOnboardingComplete(false);
            setOnboardingDefaults(null);
            setOnboardingReadiness(null);
            setAuthError(
              authContext.cameFromOauthCallback && !hasCookie
                ? "Session cookie not restored on this browser."
                : null
            );
            setAuthChecked(true);
          }
          clearAuthCallbackContext();
          return;
        }

        const onboardingStatusResponse = await fetch(
          `${BACKEND_URL}/api/onboarding/status?bootstrap=${bootstrapNonce}`,
          {
            credentials: "include",
            cache: "no-store",
          }
        );
        const onboardingStatusPayload =
          (await onboardingStatusResponse.json()) as OnboardingStatusResponse;

        if (!onboardingStatusResponse.ok) {
          if (
            onboardingStatusResponse.status === 412 &&
            onboardingStatusPayload.code === "EBAY_REAUTH_REQUIRED"
          ) {
            if (!cancelled) {
              setApiOptions(null);
              setIsConnected(false);
              setOnboardingComplete(false);
              setOnboardingDefaults(null);
              setOnboardingReadiness(null);
              setAuthError(
                onboardingStatusPayload.message ||
                  "Reconnect eBay to grant seller identity permissions."
              );
              setAuthChecked(true);
            }
            clearAuthCallbackContext();
            return;
          }

          throw new Error(
            onboardingStatusPayload.message ||
              `Onboarding status request failed with status ${onboardingStatusResponse.status}`
          );
        }

        const onboardingComplete = Boolean(onboardingStatusPayload.completed);

        if (!onboardingComplete) {
          const onboardingDefaultsResponse = await fetch(
            `${BACKEND_URL}/api/onboarding/defaults?bootstrap=${bootstrapNonce}`,
            {
              credentials: "include",
              cache: "no-store",
            }
          );
          const onboardingDefaultsPayload =
            (await onboardingDefaultsResponse.json()) as OnboardingDefaultsResponse;

          if (!onboardingDefaultsResponse.ok) {
            throw new Error(
              onboardingDefaultsPayload.message ||
                `Onboarding defaults request failed with status ${onboardingDefaultsResponse.status}`
            );
          }

          if (!cancelled) {
            setApiOptions(null);
            setIsConnected(true);
            setOnboardingComplete(false);
            setOnboardingDefaults(onboardingDefaultsPayload.defaults || null);
            setOnboardingReadiness(onboardingStatusPayload.ebayReadiness || null);
            setAuthChecked(true);
          }
          clearAuthCallbackContext();
          return;
        }

        const nextApiOptions = await requestGeminiSession();

        if (!nextApiOptions) {
          if (!cancelled) {
            setApiOptions(null);
            setIsConnected(false);
            setOnboardingComplete(false);
            setOnboardingDefaults(null);
            setOnboardingReadiness(null);
            setAuthChecked(true);
          }
          clearAuthCallbackContext();
          return;
        }

        if (!cancelled) {
          setApiOptions(nextApiOptions);
          setIsConnected(true);
          setOnboardingComplete(true);
          setOnboardingDefaults(null);
          setOnboardingReadiness(onboardingStatusPayload.ebayReadiness || null);
          setAuthChecked(true);
        }
        clearAuthCallbackContext();
      } catch (error) {
        if (!cancelled) {
          setAuthError(error instanceof Error ? error.message : String(error));
          setApiOptions(null);
          setIsConnected(false);
          setOnboardingComplete(false);
          setOnboardingDefaults(null);
          setOnboardingReadiness(null);
          setAuthChecked(true);
        }
        clearAuthCallbackContext();
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [bootstrapVersion]);

  async function disconnectEbay() {
    try {
      setDisconnecting(true);
      const response = await fetch(`${BACKEND_URL}/api/oauth/ebay/disconnect`, {
        method: "POST",
        credentials: "include",
      });
      const payload = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(
          payload.message ||
            `Disconnect request failed with status ${response.status}`
        );
      }

      setApiOptions(null);
      setIsConnected(false);
      setOnboardingComplete(false);
      setOnboardingDefaults(null);
      setOnboardingReadiness(null);
      setAuthError(null);
      setAuthChecked(true);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
    } finally {
      setDisconnecting(false);
    }
  }

  const connectUrl =
    typeof window === "undefined"
      ? `${BACKEND_URL}/auth/ebay/start?returnTo=${encodeURIComponent(BACKEND_URL)}`
      : `${BACKEND_URL}/auth/ebay/start?returnTo=${encodeURIComponent(
          getAuthCallbackContext().returnToUrl
        )}`;

  if (!authChecked) {
    return (
      <div className="App">
        <main>
          <p>Checking secure seller session...</p>
        </main>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="App">
        <AuthGate authError={authError} connectUrl={connectUrl} />
      </div>
    );
  }

  if (!onboardingComplete || !apiOptions) {
    return (
      <div className="App">
        <OnboardingScreen
          authError={authError}
          initialDefaults={onboardingDefaults}
          initialReadiness={onboardingReadiness}
          disconnecting={disconnecting}
          onDisconnect={disconnectEbay}
          onSaved={() => setBootstrapVersion((current) => current + 1)}
        />
      </div>
    );
  }

  return (
    <div className="App App--seller">
      <LiveAPIProvider options={apiOptions}>
        <div className="seller-shell">
          {consoleOpen ? (
            <button
              className="seller-shell__console-backdrop"
              type="button"
              aria-label="Hide console"
              onClick={() => setConsoleOpen(false)}
            />
          ) : null}
          <SidePanel open={consoleOpen} onClose={() => setConsoleOpen(false)} />
          <main className="seller-shell__main">
            <header className="seller-shell__header">
              <div className="seller-shell__brand">
                <div className="seller-shell__brand-mark">AI</div>
                <div>
                  <p className="seller-shell__eyebrow">Gemini Live seller agent</p>
                  <h1>LiveGSeller</h1>
                </div>
              </div>
              <div className="seller-shell__header-actions">
                <button
                  className="seller-shell__console-toggle"
                  type="button"
                  onClick={() => setConsoleOpen((current) => !current)}
                  aria-expanded={consoleOpen}
                  aria-controls="seller-console"
                >
                  <span className="material-symbols-outlined">
                    {consoleOpen ? "dock_to_left" : "terminal"}
                  </span>
                  <span>Console</span>
                </button>
                <span className="seller-shell__chip">Gemini Live</span>
                <span className="session-status-bar__badge">
                  eBay seller connected
                </span>
                <button
                  className="session-status-bar__button"
                  type="button"
                  onClick={disconnectEbay}
                  disabled={disconnecting}
                >
                  {disconnecting ? "Disconnecting..." : "Disconnect eBay"}
                </button>
              </div>
            </header>

            <div className="seller-shell__body">
              <section className="seller-shell__content">
                <div className="seller-shell__preview-card">
                  <div className="seller-shell__preview-heading">
                    <div>
                      <h2>Camera, voice, and photo intake</h2>
                      <p>
                        Keep the live scan active, take photos, or upload from
                        your device before the agent builds the draft.
                      </p>
                    </div>
                    <span className="seller-shell__preview-badge">
                      {videoStream ? "Live camera active" : "Waiting for camera"}
                    </span>
                  </div>

                  <div className="seller-shell__preview">
                    <div className="seller-shell__preview-corners seller-shell__preview-corners--tl" />
                    <div className="seller-shell__preview-corners seller-shell__preview-corners--tr" />
                    <div className="seller-shell__preview-corners seller-shell__preview-corners--bl" />
                    <div className="seller-shell__preview-corners seller-shell__preview-corners--br" />
                    <video
                      className={cn("seller-shell__stream", {
                        "seller-shell__stream--hidden": !videoRef.current || !videoStream,
                      })}
                      ref={videoRef}
                      autoPlay
                      playsInline
                    />
                    {!videoStream ? (
                      <div className="seller-shell__preview-placeholder">
                        <div className="seller-shell__preview-rings" />
                        <div className="seller-shell__preview-rings seller-shell__preview-rings--outer" />
                        <span className="seller-shell__preview-icon">📷</span>
                        <p>Camera ready for scan, upload, and live guidance.</p>
                      </div>
                    ) : null}
                  </div>

                  <div className="seller-shell__hero-note">
                    <strong>Voice-first listing flow.</strong> The main seller
                    screen stays as one normalized stream with camera, draft,
                    media, and controls in the same page flow.
                  </div>
                </div>

                <ListingWorkspace capturedAssets={capturedAssets} />

                <footer className="seller-shell__controls">
                  <ControlTray
                    videoRef={videoRef}
                    supportsVideo={true}
                    onVideoStreamChange={setVideoStream}
                    onPhotoCaptured={(asset) =>
                      setCapturedAssets((current) => [asset, ...current])
                    }
                    enableEditingSettings={true}
                  >
                    {/* put your own buttons here */}
                  </ControlTray>
                </footer>
              </section>
            </div>
          </main>
        </div>
      </LiveAPIProvider>
    </div>
  );
}

export default App;
