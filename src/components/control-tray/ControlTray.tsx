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

import cn from "classnames";

import { ChangeEvent, memo, ReactNode, RefObject, useEffect, useRef, useState } from "react";
import { useLiveAPIContext } from "../../contexts/LiveAPIContext";
import { UseMediaStreamResult } from "../../hooks/use-media-stream-mux";
import { useScreenCapture } from "../../hooks/use-screen-capture";
import { useWebcam } from "../../hooks/use-webcam";
import { AudioRecorder } from "../../lib/audio-recorder";
import AudioPulse from "../audio-pulse/AudioPulse";
import { BACKEND_URL } from "../../lib/app-config";
import "./control-tray.scss";
import SettingsDialog from "../settings-dialog/SettingsDialog";

export type ControlTrayProps = {
  videoRef: RefObject<HTMLVideoElement>;
  children?: ReactNode;
  supportsVideo: boolean;
  onVideoStreamChange?: (stream: MediaStream | null) => void;
  onPhotoCaptured?: (asset: any) => void;
  enableEditingSettings?: boolean;
};

type MediaStreamButtonProps = {
  isStreaming: boolean;
  onIcon: string;
  offIcon: string;
  start: () => Promise<any>;
  stop: () => any;
  label: string;
  className?: string;
};

/**
 * button used for triggering webcam or screen-capture
 */
const MediaStreamButton = memo(
  ({
    isStreaming,
    onIcon,
    offIcon,
    start,
    stop,
    label,
    className,
  }: MediaStreamButtonProps) =>
    isStreaming ? (
      <button
        className={cn("action-button", className)}
        onClick={stop}
        aria-label={label}
        title={label}
        type="button"
      >
        <span className="material-symbols-outlined">{onIcon}</span>
      </button>
    ) : (
      <button
        className={cn("action-button", className)}
        onClick={start}
        aria-label={label}
        title={label}
        type="button"
      >
        <span className="material-symbols-outlined">{offIcon}</span>
      </button>
    )
);

function ControlTray({
  videoRef,
  children,
  onVideoStreamChange = () => {},
  onPhotoCaptured = () => {},
  supportsVideo,
  enableEditingSettings,
}: ControlTrayProps) {
  const webcam = useWebcam();
  const screenCapture = useScreenCapture();
  const videoStreams: UseMediaStreamResult[] = [webcam, screenCapture];
  const [activeVideoStream, setActiveVideoStream] =
    useState<MediaStream | null>(null);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [inVolume, setInVolume] = useState(0);
  const [audioRecorder] = useState(() => new AudioRecorder());
  const [muted, setMuted] = useState(false);
  const renderCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const connectButtonRef = useRef<HTMLButtonElement>(null);

  const { client, connected, connect, disconnect, volume } =
    useLiveAPIContext();

  useEffect(() => {
    if (!connected && connectButtonRef.current) {
      connectButtonRef.current.focus();
    }
  }, [connected]);

  useEffect(() => {
    if (!supportsVideo) {
      return;
    }

    void webcam.refreshDevices();
  }, [supportsVideo, webcam]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--volume",
      `${Math.max(5, Math.min(inVolume * 200, 8))}px`
    );
  }, [inVolume]);

  useEffect(() => {
    const onData = (base64: string) => {
      client.sendRealtimeInput([
        {
          mimeType: "audio/pcm;rate=16000",
          data: base64,
        },
      ]);
    };
    if (connected && !muted && audioRecorder) {
      audioRecorder.on("data", onData).on("volume", setInVolume).start();
    } else {
      audioRecorder.stop();
    }
    return () => {
      audioRecorder.off("data", onData).off("volume", setInVolume);
    };
  }, [connected, client, muted, audioRecorder]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = activeVideoStream;
    }

    let timeoutId = -1;

    function sendVideoFrame() {
      const video = videoRef.current;
      const canvas = renderCanvasRef.current;

      if (!video || !canvas) {
        return;
      }

      const ctx = canvas.getContext("2d")!;
      canvas.width = video.videoWidth * 0.25;
      canvas.height = video.videoHeight * 0.25;
      if (canvas.width + canvas.height > 0) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        const base64 = canvas.toDataURL("image/jpeg", 1.0);
        const data = base64.slice(base64.indexOf(",") + 1, Infinity);
        client.sendRealtimeInput([{ mimeType: "image/jpeg", data }]);
      }
      if (connected) {
        timeoutId = window.setTimeout(sendVideoFrame, 1000 / 0.5);
      }
    }
    if (connected && activeVideoStream !== null) {
      requestAnimationFrame(sendVideoFrame);
    }
    return () => {
      clearTimeout(timeoutId);
    };
  }, [connected, activeVideoStream, client, videoRef]);

  //handler for swapping from one video-stream to the next
  const changeStreams = (next?: UseMediaStreamResult) => async () => {
    if (next) {
      const mediaStream =
        next.type === "webcam"
          ? await webcam.start({
              deviceId: webcam.selectedDeviceId,
              preferEnvironment: true,
            })
          : await next.start();
      setActiveVideoStream(mediaStream);
      onVideoStreamChange(mediaStream);
    } else {
      setActiveVideoStream(null);
      onVideoStreamChange(null);
    }

    videoStreams.filter((msr) => msr !== next).forEach((msr) => msr.stop());
  };

  const switchToCamera = async (deviceId: string) => {
    webcam.setSelectedDeviceId(deviceId);
    const mediaStream = await webcam.start({ deviceId });
    setActiveVideoStream(mediaStream);
    onVideoStreamChange(mediaStream);
    screenCapture.stop();
    setCameraMenuOpen(false);
  };

  const capturePhotoBlob = async () => {
    if (!activeVideoStream) {
      throw new Error("No active video stream to capture from.");
    }
    const track = activeVideoStream.getVideoTracks()[0];
    if (!track) {
      throw new Error("No active camera track available.");
    }

    if ("ImageCapture" in window) {
      try {
        const imageCapture = new (window as any).ImageCapture(track);
        const blob = await imageCapture.takePhoto();
        if (blob) {
          return blob;
        }
      } catch (_error) {
        // fallback to canvas below
      }
    }

    const video = videoRef.current;
    if (!video) {
      throw new Error("Video preview is not available.");
    }

    const canvas = document.createElement("canvas");
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not create a canvas capture context.");
    }
    context.drawImage(video, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.95)
    );
    if (!blob) {
      throw new Error("Canvas photo capture failed.");
    }
    return blob;
  };

  const handleTakePhoto = async () => {
    try {
      setIsCapturingPhoto(true);
      setCaptureError(null);
      const blob = await capturePhotoBlob();
      const file = new File([blob], `listing-photo-${Date.now()}.jpg`, {
        type: blob.type || "image/jpeg",
      });
      await uploadPhotoFiles([file]);
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsCapturingPhoto(false);
    }
  };

  const uploadPhotoFiles = async (files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append("photos", file);
    });

    const response = await fetch(`${BACKEND_URL}/api/media/listing-photos`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload.assets) || payload.assets.length === 0) {
      throw new Error(
        payload.message || `Photo upload failed with status ${response.status}`
      );
    }

    payload.assets.forEach((asset: any) => onPhotoCaptured(asset));
  };

  const handleUploadPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) {
      return;
    }

    try {
      setIsUploadingPhotos(true);
      setCaptureError(null);
      await uploadPhotoFiles(files);
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsUploadingPhotos(false);
    }
  };

  return (
    <section className="control-tray">
      <canvas style={{ display: "none" }} ref={renderCanvasRef} />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose listing photos"
        onChange={(event) => void handleUploadPhotos(event)}
      />
      <div className="control-tray__status">
        <div className="control-tray__audio-indicator">
          <AudioPulse volume={volume} active={connected} hover={false} />
          <span>{connected ? "Live session active" : "Ready to connect"}</span>
        </div>
      </div>

      <nav className={cn("actions-nav", { disabled: !connected })}>
        <button
          className={cn("action-button mic-button", {
            connected: !muted,
          })}
          onClick={() => setMuted(!muted)}
          type="button"
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          title={muted ? "Unmute microphone" : "Mute microphone"}
        >
          {!muted ? (
            <span className="material-symbols-outlined filled">mic</span>
          ) : (
            <span className="material-symbols-outlined filled">mic_off</span>
          )}
        </button>

        {enableEditingSettings ? (
          <SettingsDialog
            triggerIcon="more_horiz"
            triggerLabel="Settings"
            triggerAriaLabel="Open settings"
            triggerClassName="action-button outlined"
          />
        ) : (
          <button
            className="action-button outlined disabled"
            type="button"
            aria-label="Settings unavailable"
            title="Settings unavailable"
          >
            <span className="material-symbols-outlined">more_horiz</span>
          </button>
        )}

        {supportsVideo && (
          <>
            <MediaStreamButton
              isStreaming={screenCapture.isStreaming}
              start={changeStreams(screenCapture)}
              stop={changeStreams()}
              onIcon="cancel_presentation"
              offIcon="present_to_all"
              label={
                screenCapture.isStreaming
                  ? "Stop screen sharing"
                  : "Share screen"
              }
              className="outlined"
            />
            <MediaStreamButton
              isStreaming={webcam.isStreaming}
              start={changeStreams(webcam)}
              stop={changeStreams()}
              onIcon="videocam_off"
              offIcon="videocam"
              label={
                webcam.isStreaming ? "Stop camera preview" : "Start camera preview"
              }
              className="outlined"
            />
          </>
        )}
        {supportsVideo ? (
          <>
            <div className="control-tray__camera-tools">
              <button
                className="action-button outlined"
                type="button"
                onClick={() => setCameraMenuOpen((open) => !open)}
                aria-label="Switch camera"
                title="Switch camera"
              >
                <span className="material-symbols-outlined">cameraswitch</span>
              </button>
              {cameraMenuOpen ? (
                <div className="control-tray__camera-menu">
                  {webcam.devices.length > 0 ? (
                    webcam.devices.map((device) => (
                      <button
                        key={device.deviceId}
                        type="button"
                        className={cn("control-tray__camera-option", {
                          "is-selected":
                            webcam.selectedDeviceId === device.deviceId,
                        })}
                        onClick={() => void switchToCamera(device.deviceId)}
                      >
                        {device.label}
                      </button>
                    ))
                  ) : (
                    <p>No camera list yet. Start camera permission first.</p>
                  )}
                </div>
              ) : null}
            </div>
            <button
              className="action-button outlined"
              type="button"
              onClick={handleTakePhoto}
              disabled={!webcam.isStreaming || isCapturingPhoto}
              title="Take listing photo"
              aria-label="Take listing photo"
            >
              <span className="material-symbols-outlined">
                {isCapturingPhoto ? "hourglass_top" : "photo_camera"}
              </span>
            </button>
            <button
              className="action-button outlined"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPhotos}
              title="Upload listing photos"
              aria-label="Upload listing photos"
            >
              <span className="material-symbols-outlined">
                {isUploadingPhotos ? "hourglass_top" : "upload"}
              </span>
            </button>
          </>
        ) : null}

        <button
          ref={connectButtonRef}
          className={cn("action-button connect-toggle", { connected })}
          onClick={connected ? disconnect : connect}
          type="button"
          aria-label={connected ? "Pause live session" : "Start live session"}
          title={connected ? "Pause live session" : "Start live session"}
        >
          <span className="material-symbols-outlined filled">
            {connected ? "pause" : "play_arrow"}
          </span>
        </button>

        {children}
      </nav>

      {captureError ? (
        <div className="control-tray__capture-error">{captureError}</div>
      ) : null}
    </section>
  );
}

export default memo(ControlTray);
