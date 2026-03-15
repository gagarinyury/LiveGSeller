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
import cn from "classnames";
import { LiveClientOptions } from "./types";
import { BACKEND_URL, GEMINI_API_VERSION } from "./lib/app-config";

type GeminiSessionResponse = {
  token: string;
  apiVersion?: string;
  message?: string;
};

type AuthStatusResponse = {
  tokenStatus?: {
    connected?: boolean;
  };
  session?: {
    hasCookie?: boolean;
  };
  message?: string;
};

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [apiOptions, setApiOptions] = useState<LiveClientOptions | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        setAuthError(null);

        const statusResponse = await fetch(`${BACKEND_URL}/api/oauth/ebay/status`, {
          credentials: "include",
        });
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
            setAuthChecked(true);
          }
          return;
        }

        const response = await fetch(`${BACKEND_URL}/api/gemini/session`, {
          method: "POST",
          credentials: "include",
        });
        const payload = (await response.json()) as GeminiSessionResponse;

        if (!response.ok || !("token" in payload)) {
          if (response.status === 412) {
            if (!cancelled) {
              setApiOptions(null);
              setIsConnected(false);
              setAuthChecked(true);
            }
            return;
          }
          throw new Error(
            payload.message ||
              `Gemini session request failed with status ${response.status}`
          );
        }

        if (!cancelled) {
          setApiOptions({
            apiKey: payload.token,
            apiVersion: payload.apiVersion || GEMINI_API_VERSION,
          });
          setIsConnected(true);
          setAuthChecked(true);
        }
      } catch (error) {
        if (!cancelled) {
          setAuthError(error instanceof Error ? error.message : String(error));
          setApiOptions(null);
          setIsConnected(false);
          setAuthChecked(true);
        }
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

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

  if (!isConnected || !apiOptions) {
    return (
      <div className="App">
        <AuthGate authError={authError} connectUrl={connectUrl} />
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
              <ListingWorkspace />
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
