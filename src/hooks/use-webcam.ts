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

import { useState, useEffect } from "react";
import { UseMediaStreamResult } from "./use-media-stream-mux";

export type VideoInputDevice = {
  deviceId: string;
  label: string;
};

export type UseWebcamResult = UseMediaStreamResult & {
  devices: VideoInputDevice[];
  selectedDeviceId: string | null;
  refreshDevices: () => Promise<VideoInputDevice[]>;
  setSelectedDeviceId: (deviceId: string | null) => void;
};

type WebcamStartOptions = {
  deviceId?: string | null;
  preferEnvironment?: boolean;
};

async function listVideoInputDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "videoinput")
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Camera ${index + 1}`,
    }));
}

export function useWebcam(): UseWebcamResult {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [devices, setDevices] = useState<VideoInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  useEffect(() => {
    const handleStreamEnded = () => {
      setIsStreaming(false);
      setStream(null);
    };
    if (stream) {
      stream
        .getTracks()
        .forEach((track) => track.addEventListener("ended", handleStreamEnded));
      return () => {
        stream
          .getTracks()
          .forEach((track) =>
            track.removeEventListener("ended", handleStreamEnded),
          );
      };
    }
  }, [stream]);

  const refreshDevices = async () => {
    const nextDevices = await listVideoInputDevices();
    setDevices(nextDevices);
    if (
      nextDevices.length > 0 &&
      !nextDevices.some((device) => device.deviceId === selectedDeviceId)
    ) {
      setSelectedDeviceId(nextDevices[0].deviceId);
    }
    return nextDevices;
  };

  const start = async (options: WebcamStartOptions = {}) => {
    const nextDeviceId =
      options.deviceId === undefined ? selectedDeviceId : options.deviceId;
    const mediaStream = await navigator.mediaDevices.getUserMedia({
      video:
        nextDeviceId && nextDeviceId.trim().length > 0
          ? {
              deviceId: { exact: nextDeviceId },
            }
          : options.preferEnvironment
            ? {
                facingMode: { ideal: "environment" },
              }
            : true,
    });

    const trackSettings = mediaStream.getVideoTracks()[0]?.getSettings?.();
    const activeDeviceId =
      typeof trackSettings?.deviceId === "string" ? trackSettings.deviceId : null;

    if (activeDeviceId) {
      setSelectedDeviceId(activeDeviceId);
    }
    setStream(mediaStream);
    setIsStreaming(true);
    await refreshDevices();
    return mediaStream;
  };

  const stop = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
      setIsStreaming(false);
    }
  };

  const result: UseMediaStreamResult = {
    type: "webcam",
    start,
    stop,
    isStreaming,
    stream,
  };

  return {
    ...result,
    devices,
    selectedDeviceId,
    refreshDevices,
    setSelectedDeviceId,
  };
}
