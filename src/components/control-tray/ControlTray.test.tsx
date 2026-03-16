import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ControlTray from "./ControlTray";

const mockUseLiveAPIContext = jest.fn();
const mockWebcam = {
  type: "webcam",
  isStreaming: false,
  devices: [],
  selectedDeviceId: null,
  setSelectedDeviceId: jest.fn(),
  refreshDevices: jest.fn().mockResolvedValue(undefined),
  start: jest.fn().mockResolvedValue(null),
  stop: jest.fn(),
};
const mockScreenCapture = {
  type: "screen",
  isStreaming: false,
  start: jest.fn().mockResolvedValue(null),
  stop: jest.fn(),
};

jest.mock("../../contexts/LiveAPIContext", () => ({
  useLiveAPIContext: () => mockUseLiveAPIContext(),
}));

jest.mock("../../hooks/use-webcam", () => ({
  useWebcam: () => mockWebcam,
}));

jest.mock("../../hooks/use-screen-capture", () => ({
  useScreenCapture: () => mockScreenCapture,
}));

jest.mock("../../lib/audio-recorder", () => ({
  AudioRecorder: class MockAudioRecorder {
    on() {
      return this;
    }
    off() {
      return this;
    }
    start() {
      return this;
    }
    stop() {
      return this;
    }
  },
}));

jest.mock("../audio-pulse/AudioPulse", () => () => <div>AudioPulse</div>);
jest.mock("../settings-dialog/SettingsDialog", () => () => <div>SettingsDialog</div>);

describe("ControlTray", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLiveAPIContext.mockReturnValue({
      client: {
        sendRealtimeInput: jest.fn(),
      },
      connected: false,
      connect: jest.fn(),
      disconnect: jest.fn(),
      volume: 0,
    });
    global.fetch = jest.fn();
  });

  test("uploads selected local photos from device storage", async () => {
    const onPhotoCaptured = jest.fn();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        assets: [
          { assetId: "asset-1", url: "https://cdn.example.com/photo-1.jpg" },
          { assetId: "asset-2", url: "https://cdn.example.com/photo-2.jpg" },
        ],
      }),
    });

    const { container } = render(
      <ControlTray
        videoRef={{ current: null }}
        supportsVideo={true}
        onPhotoCaptured={onPhotoCaptured}
      />
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    const fileOne = new File(["one"], "one.jpg", { type: "image/jpeg" });
    const fileTwo = new File(["two"], "two.jpg", { type: "image/jpeg" });

    fireEvent.change(input, {
      target: {
        files: [fileOne, fileTwo],
      },
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/media/listing-photos"),
        expect.objectContaining({
          method: "POST",
          credentials: "include",
          body: expect.any(FormData),
        })
      );
    });

    await waitFor(() => {
      expect(onPhotoCaptured).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ assetId: "asset-1" })
      );
      expect(onPhotoCaptured).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ assetId: "asset-2" })
      );
    });
    expect(screen.getByLabelText(/upload listing photos/i)).toBeInTheDocument();
  });
});
