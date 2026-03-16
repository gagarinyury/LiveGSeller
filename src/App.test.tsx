import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import { BACKEND_URL, GEMINI_MODEL } from "./lib/app-config";

jest.mock("./contexts/LiveAPIContext", () => ({
  LiveAPIProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("./components/side-panel/SidePanel", () =>
  ({ open, onClose }: { open?: boolean; onClose?: () => void }) =>
    open ? (
      <div>
        <span>SidePanel</span>
        <button type="button" onClick={onClose}>
          Hide console
        </button>
      </div>
    ) : null
);
jest.mock(
  "./components/control-tray/ControlTray",
  () =>
    ({ children }: { children?: React.ReactNode }) =>
      <div>
        <span>ControlTray</span>
        {children}
      </div>
);
jest.mock(
  "./components/listing-workspace/ListingWorkspace",
  () => () => <div>ListingWorkspace</div>
);
jest.mock(
  "./components/onboarding-screen/OnboardingScreen",
  () => () => <div>OnboardingScreen</div>
);

test("frontend app config stays defined", () => {
  expect(BACKEND_URL).toBeTruthy();
  expect(GEMINI_MODEL).toMatch(/gemini/i);
});

test("app shows explicit cookie-restore error after oauth callback marker with no cookie", async () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      session: {
        hasCookie: false,
      },
      tokenStatus: {
        connected: false,
      },
    }),
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  window.history.pushState({}, "", "/?auth_callback=1&auth_trace=trace-1");

  render(<App />);

  expect(
    await screen.findByText("Session cookie not restored on this browser.")
  ).toBeInTheDocument();

  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("auth_trace=trace-1"),
      expect.objectContaining({
        credentials: "include",
        cache: "no-store",
      })
    )
  );

  expect(window.location.search).toBe("");
  global.fetch = originalFetch;
});

test("connected seller shell keeps console hidden until explicitly opened", async () => {
  const originalFetch = global.fetch;
  const fetchMock = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        session: { hasCookie: true },
        tokenStatus: { connected: true },
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        completed: true,
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        token: "token-1",
        apiVersion: "v1alpha",
      }),
    });
  global.fetch = fetchMock as unknown as typeof fetch;

  render(<App />);

  expect(await screen.findByText("LiveGSeller")).toBeInTheDocument();
  expect(screen.getByText("ListingWorkspace")).toBeInTheDocument();
  expect(screen.queryByText("SidePanel")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /console/i }));

  expect(await screen.findByText("SidePanel")).toBeInTheDocument();

  global.fetch = originalFetch;
});
