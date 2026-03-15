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
import cn from "classnames";
import { LiveClientOptions } from "./types";
import { BACKEND_URL, GEMINI_API_VERSION } from "./lib/app-config";

type GeminiSessionResponse = {
  token: string;
  apiVersion?: string;
  message?: string;
};

function App() {
  // this video reference is used for displaying the active stream, whether that is the webcam or screen capture
  // feel free to style as you see fit
  const videoRef = useRef<HTMLVideoElement>(null);
  // either the screen capture, the video or null, if null we hide it
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [apiOptions, setApiOptions] = useState<LiveClientOptions | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function createGeminiSession() {
      try {
        const response = await fetch(`${BACKEND_URL}/api/gemini/session`, {
          method: "POST",
        });
        const payload = (await response.json()) as GeminiSessionResponse;

        if (!response.ok || !("token" in payload)) {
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
        }
      } catch (error) {
        if (!cancelled) {
          setAuthError(error instanceof Error ? error.message : String(error));
        }
      }
    }

    createGeminiSession();

    return () => {
      cancelled = true;
    };
  }, []);

  if (authError) {
    return (
      <div className="App">
        <main>
          <p>Gemini Live session bootstrap failed.</p>
          <p>{authError}</p>
        </main>
      </div>
    );
  }

  if (!apiOptions) {
    return (
      <div className="App">
        <main>
          <p>Preparing secure Gemini Live session...</p>
        </main>
      </div>
    );
  }

  return (
    <div className="App">
      <LiveAPIProvider options={apiOptions}>
        <div className="streaming-console">
          <SidePanel />
          <main>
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
