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
import { BACKEND_URL, GEMINI_API_VERSION } from "./lib/app-config";

type GeminiSessionResponse = {
  token: string;
  apiVersion?: string;
  message?: string;
};

type AuthStatusResponse = {
  code?: string;
  tokenStatus?: {
    connected?: boolean;
  };
  session?: {
    hasCookie?: boolean;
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

        const statusResponse = await fetch(
          `${BACKEND_URL}/api/oauth/ebay/status?bootstrap=${bootstrapNonce}`,
          {
            credentials: "include",
            cache: "no-store",
          }
        );
        const statusPayload = (await statusResponse.json()) as AuthStatusResponse;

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
            setAuthChecked(true);
          }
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
          window.location.href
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
    <div className="App">
      <LiveAPIProvider options={apiOptions}>
        <div className="streaming-console">
          <SidePanel />
          <main>
            <div className="session-status-bar">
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
            <div className="main-app-area">
              <ListingWorkspace capturedAssets={capturedAssets} />
              <video
                className={cn("stream", {
                  hidden: !videoRef.current || !videoStream,
                })}
                ref={videoRef}
                autoPlay
                playsInline
              />
            </div>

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
          </main>
        </div>
      </LiveAPIProvider>
    </div>
  );
}

export default App;
