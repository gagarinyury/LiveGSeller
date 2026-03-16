import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ListingWorkspace from "./ListingWorkspace";

jest.mock("@google/genai", () => ({
  Modality: {
    AUDIO: "AUDIO",
  },
}));

const mockUseLiveAPIContext = jest.fn();
const mockUseAgentOrchestrator = jest.fn();

jest.mock("../../contexts/LiveAPIContext", () => ({
  useLiveAPIContext: () => mockUseLiveAPIContext(),
}));

jest.mock("../../hooks/use-agent-orchestrator", () => ({
  useAgentOrchestrator: (...args: any[]) => mockUseAgentOrchestrator(...args),
}));

type HandlerMap = Record<string, (...args: any[]) => void>;
type MockClient = {
  handlers: HandlerMap;
  on: jest.Mock;
  off: jest.Mock;
  sendToolResponse: jest.Mock;
};

function createMockClient(): MockClient {
  const handlers: HandlerMap = {};
  return {
    handlers,
    on: jest.fn((event: string, handler: (...args: any[]) => void) => {
      handlers[event] = handler;
      return mockClient;
    }),
    off: jest.fn((event: string) => {
      delete handlers[event];
      return mockClient;
    }),
    sendToolResponse: jest.fn(),
  };
}

let mockClient = createMockClient();
const setConfig = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockClient = createMockClient();
  mockUseLiveAPIContext.mockReturnValue({
    client: mockClient,
    setConfig,
  });
  mockUseAgentOrchestrator.mockReturnValue({
    traceId: null,
    traceEvents: [],
    plannerSummary: null,
    plannerOutput: null,
    traceError: null,
    plannerError: null,
    observeTrace: jest.fn(),
    recordLiveEvent: jest.fn().mockResolvedValue(undefined),
    requestPlanNextStep: jest.fn().mockResolvedValue(null),
    refreshTrace: jest.fn().mockResolvedValue([]),
  });
  global.fetch = jest.fn();
});

afterEach(() => {
  jest.resetAllMocks();
});

test("loads Gemini tool declarations into live config", async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ok: true,
      tools: [
        {
          functionDeclarations: [
            {
              name: "get_user_listings",
              description: "List listings",
              parametersJsonSchema: { type: "object", properties: {} },
            },
          ],
        },
      ],
    }),
  });

  render(<ListingWorkspace />);

  await waitFor(() => {
    expect(setConfig).toHaveBeenCalled();
  });

  const config = setConfig.mock.calls.at(-1)?.[0];
  expect(config.tools).toEqual([
    {
      functionDeclarations: [
        expect.objectContaining({
          name: "get_user_listings",
        }),
      ],
    },
  ]);
  expect(config.systemInstruction.parts[0].text).toMatch(/Backend tools are connected/i);
  expect(screen.getByText(/1 Gemini tools loaded/i)).toBeInTheDocument();
});

test("executes read-only tool calls and returns tool responses to Gemini", async () => {
  (global.fetch as jest.Mock)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        tools: [
          {
            functionDeclarations: [
              {
                name: "get_user_listings",
                description: "List listings",
                parametersJsonSchema: { type: "object", properties: {} },
              },
            ],
          },
        ],
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        toolName: "get_user_listings",
        result: {
          marketplaceId: "EBAY_FR",
          items: [
            {
              offerId: "offer-1",
              title: "MacBook Air",
              status: "PUBLISHED",
              price: "551.0",
              currency: "EUR",
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
          hasPrev: false,
          hasNext: false,
        },
      }),
    });

  render(<ListingWorkspace />);

  await waitFor(() => {
    expect(mockClient.handlers.toolcall).toBeDefined();
  });

  mockClient.handlers.toolcall({
    functionCalls: [
      {
        id: "fc-1",
        name: "get_user_listings",
        args: {},
      },
    ],
  });

  await waitFor(() => {
    expect(mockClient.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        {
          id: "fc-1",
          name: "get_user_listings",
          response: {
            output: expect.objectContaining({
              marketplaceId: "EBAY_FR",
              total: 1,
            }),
          },
        },
      ],
    });
  });

  expect(screen.getByText(/MacBook Air · PUBLISHED/i)).toBeInTheDocument();
});

test("shows confirmation UI for destructive tools and supports reject/confirm", async () => {
  (global.fetch as jest.Mock)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        tools: [
          {
            functionDeclarations: [
              {
                name: "publish_listing",
                description: "Publish listing",
                parametersJsonSchema: { type: "object", properties: {} },
              },
            ],
          },
        ],
      }),
    })
    .mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        ok: false,
        code: "CONFIRMATION_REQUIRED",
        message: "Confirmation required.",
        details: {
          confirmationToken: "confirm-1",
          confirmationSummary: {
            title: "Publish listing",
            summary: "Publish draft draft-1 to eBay",
            args: { draftId: "draft-1", confirmed: true },
          },
        },
      }),
    });

  render(<ListingWorkspace />);

  await waitFor(() => {
    expect(mockClient.handlers.toolcall).toBeDefined();
  });

  mockClient.handlers.toolcall({
    functionCalls: [
      {
        id: "fc-2",
        name: "publish_listing",
        args: { draftId: "draft-1", confirmed: true },
      },
    ],
  });

  expect(await screen.findByText(/Confirmation Required/i)).toBeInTheDocument();
  fireEvent.click(screen.getByText("No"));

  await waitFor(() => {
    expect(mockClient.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        {
          id: "fc-2",
          name: "publish_listing",
          response: {
            output: expect.objectContaining({
              cancelled: true,
              code: "USER_CANCELLED",
            }),
          },
        },
      ],
    });
  });

  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: false,
    status: 409,
    json: async () => ({
      ok: false,
      code: "CONFIRMATION_REQUIRED",
      message: "Confirmation required.",
      details: {
        confirmationToken: "confirm-2",
        confirmationSummary: {
          title: "Publish listing",
          summary: "Publish draft draft-1 to eBay",
          args: { draftId: "draft-1", confirmed: true },
        },
      },
    }),
  });
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ok: true,
      toolName: "publish_listing",
      result: {
        draftId: "draft-1",
        offerId: "offer-1",
        offerStatus: "PUBLISHED",
        listingId: "listing-1",
        sku: "EGL-1",
        published: true,
        inventoryItemPayload: {},
        offerPayload: {},
      },
    }),
  });

  mockClient.handlers.toolcall({
    functionCalls: [
      {
        id: "fc-3",
        name: "publish_listing",
        args: { draftId: "draft-1", confirmed: true },
      },
    ],
  });

  expect(await screen.findByText(/Publish listing/i)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Yes"));

  await waitFor(() => {
    expect(mockClient.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        {
          id: "fc-3",
          name: "publish_listing",
          response: {
            output: expect.objectContaining({
              published: true,
              offerId: "offer-1",
            }),
          },
        },
      ],
    });
  });
});

test("surfaces captured assets immediately in the workspace", async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ok: true,
      tools: [
        {
          functionDeclarations: [],
        },
      ],
    }),
  });

  render(
    <ListingWorkspace
      capturedAssets={[
        {
          assetId: "asset-1",
          assetName: "listing-photo-1.jpg",
          url: "https://cdn.example.com/media/listing-photos/photo-1.jpg",
          mimeType: "image/jpeg",
          updatedAt: "2026-03-16T00:00:00.000Z",
          createdAt: "2026-03-16T00:00:00.000Z",
        } as any,
      ]}
    />
  );

  expect(await screen.findByText(/listing-photo-1\.jpg/i)).toBeInTheDocument();
});
