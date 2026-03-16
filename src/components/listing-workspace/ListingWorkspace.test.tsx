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
  BACKEND_PLANNER_PREFIX: "[BACKEND_PLANNER]",
}));

type HandlerMap = Record<string, (...args: any[]) => void>;
type MockClient = {
  handlers: HandlerMap;
  on: jest.Mock;
  off: jest.Mock;
  send: jest.Mock;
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
    send: jest.fn(),
    sendToolResponse: jest.fn(),
  };
}

let mockClient = createMockClient();
const setConfig = jest.fn();
let mockAgent: any;

beforeEach(() => {
  jest.clearAllMocks();
  mockClient = createMockClient();
  mockUseLiveAPIContext.mockReturnValue({
    client: mockClient,
    setConfig,
  });
  mockAgent = {
    traceId: null,
    traceEvents: [],
    plannerSummary: null,
    plannerOutput: null,
    traceError: null,
    plannerError: null,
    latestUserMessage: null,
    observeTrace: jest.fn(),
    recordLiveEvent: jest.fn().mockResolvedValue(undefined),
    requestPlanNextStep: jest.fn().mockResolvedValue(null),
    refreshTrace: jest.fn().mockResolvedValue([]),
  };
  mockUseAgentOrchestrator.mockReturnValue(mockAgent);
  global.fetch = jest.fn();
});

afterEach(() => {
  jest.resetAllMocks();
});

test("loads only the public live Gemini tool declarations into config", async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ok: true,
      tools: [
        {
          functionDeclarations: [
            {
              name: "start_or_continue_listing",
              description: "Start or continue listing",
              parametersJsonSchema: { type: "object", properties: {} },
            },
            {
              name: "submit_listing_facts",
              description: "Submit listing facts",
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
          name: "start_or_continue_listing",
        }),
        expect.objectContaining({
          name: "submit_listing_facts",
        }),
      ],
    },
  ]);
  expect(config.systemInstruction.parts[0].text).toMatch(/Use only these high-level tools/i);
  expect(screen.getByText(/2 Gemini tools loaded/i)).toBeInTheDocument();
});

test("executes a public review tool call and returns the tool response to Gemini", async () => {
  (global.fetch as jest.Mock)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        tools: [
          {
            functionDeclarations: [
              {
                name: "request_publish_review",
                description: "Request publish review",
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
        toolName: "request_publish_review",
        result: {
          draftId: "draft-1",
          draft: {
            itemType: "phone",
            title: "iPhone 13 Pro Max",
            condition: "used_very_good",
            price: 552,
            quantity: 1,
            categoryId: "9355",
            itemSpecifics: {
              Brand: "Apple",
            },
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            description: "Auto-generated description.",
            shipping: {},
            status: "ready",
          },
          validation: {
            valid: true,
            recommendedStatus: "ready",
            missingFields: [],
            missingAspectNames: [],
            warnings: [],
          },
          nextQuestion: null,
          reasonSummary: "Draft ready.",
          reviewReady: true,
          review: {
            title: "iPhone 13 Pro Max",
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            price: 552,
            condition: "used_very_good",
            categoryId: "9355",
            itemSpecifics: {
              Brand: "Apple",
            },
            description: "Auto-generated description.",
            status: "ready",
          },
          recentInternalActions: [],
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
        name: "request_publish_review",
        args: { draftId: "draft-1" },
      },
    ],
  });

  await waitFor(() => {
    expect(mockClient.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        {
          id: "fc-1",
          name: "request_publish_review",
          response: {
            output: expect.objectContaining({
              draftId: "draft-1",
              reviewReady: true,
            }),
          },
        },
      ],
    });
  });

  expect(await screen.findByText(/Your draft is ready/i)).toBeInTheDocument();
  expect(screen.getAllByText(/iPhone 13 Pro Max/i).length).toBeGreaterThan(0);
  expect(mockAgent.requestPlanNextStep).not.toHaveBeenCalled();
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_send_started",
      functionCallId: "fc-1",
      toolName: "request_publish_review",
      payload: expect.objectContaining({
        responseKind: "success",
      }),
    })
  );
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_sent",
      functionCallId: "fc-1",
      toolName: "request_publish_review",
      payload: expect.objectContaining({
        responseKind: "success",
      }),
    })
  );
});

test("shows confirmation UI for confirm_publish_listing and supports reject/confirm", async () => {
  (global.fetch as jest.Mock)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        tools: [
          {
            functionDeclarations: [
              {
                name: "confirm_publish_listing",
                description: "Confirm publish listing",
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
            summary: "This will publish the current eBay draft.",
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
        name: "confirm_publish_listing",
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
          name: "confirm_publish_listing",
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
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_send_started",
      functionCallId: "fc-2",
      toolName: "confirm_publish_listing",
      payload: expect.objectContaining({
        responseKind: "cancelled",
      }),
    })
  );
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_sent",
      functionCallId: "fc-2",
      toolName: "confirm_publish_listing",
      payload: expect.objectContaining({
        responseKind: "cancelled",
      }),
    })
  );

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
          summary: "This will publish the current eBay draft.",
          args: { draftId: "draft-1", confirmed: true },
        },
      },
    }),
  });
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ok: true,
      toolName: "confirm_publish_listing",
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
        name: "confirm_publish_listing",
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
          name: "confirm_publish_listing",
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
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_send_started",
      functionCallId: "fc-3",
      toolName: "confirm_publish_listing",
      payload: expect.objectContaining({
        responseKind: "success",
      }),
    })
  );
  expect(mockAgent.recordLiveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      eventType: "live_tool_response_sent",
      functionCallId: "fc-3",
      toolName: "confirm_publish_listing",
      payload: expect.objectContaining({
        responseKind: "success",
      }),
    })
  );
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

test("shows a publish-ready review card and supports manual publish/edit actions", async () => {
  mockUseAgentOrchestrator.mockReturnValue({
    traceId: "trace-1",
    traceEvents: [],
    plannerSummary: null,
    plannerOutput: null,
    traceError: null,
    plannerError: null,
    latestUserMessage: "iPhone 13 Pro Max",
    observeTrace: jest.fn(),
    recordLiveEvent: jest.fn().mockResolvedValue(undefined),
    requestPlanNextStep: jest.fn().mockResolvedValue(null),
    refreshTrace: jest.fn().mockResolvedValue([]),
  });

  (global.fetch as jest.Mock)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        tools: [
          {
            functionDeclarations: [],
          },
        ],
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        toolName: "request_publish_review",
        result: {
          draftId: "draft-1",
          draft: {
            itemType: "phone",
            title: "iPhone 13 Pro Max",
            condition: "used_excellent",
            price: 552,
            quantity: 1,
            categoryId: "9355",
            itemSpecifics: {
              Brand: "Apple",
              Model: "iPhone 13 Pro Max",
            },
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            description: "Auto-generated description.",
            shipping: {},
            status: "ready",
          },
          validation: {
            valid: true,
            recommendedStatus: "ready",
            missingFields: [],
            missingAspectNames: [],
            warnings: [],
          },
          nextQuestion: null,
          reasonSummary: "Draft ready.",
          reviewReady: true,
          review: {
            title: "iPhone 13 Pro Max",
            photos: ["https://cdn.example.com/media/listing-photos/photo-1.jpg"],
            price: 552,
            condition: "used_excellent",
            categoryId: "9355",
            itemSpecifics: {
              Brand: "Apple",
              Model: "iPhone 13 Pro Max",
            },
            description: "Auto-generated description.",
            status: "ready",
          },
          recentInternalActions: [],
        },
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
          confirmationToken: "confirm-review",
          confirmationSummary: {
            title: "Publish listing",
            summary: "This will publish the current eBay draft.",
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
        id: "fc-ready",
        name: "request_publish_review",
        args: { draftId: "draft-1" },
      },
    ],
  });

  expect(await screen.findByText(/Your draft is ready/i)).toBeInTheDocument();
  expect(screen.getAllByText(/iPhone 13 Pro Max/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Auto-generated description/i).length).toBeGreaterThan(
    0
  );

  fireEvent.click(screen.getByText("Publish"));
  expect(await screen.findByText(/Publish listing/i)).toBeInTheDocument();

  fireEvent.click(screen.getByText("Edit"));

  await waitFor(() => {
    expect(mockClient.send).toHaveBeenCalledWith([
      expect.objectContaining({
        text: expect.stringMatching(/The user chose Edit for draft draft-1/i),
      }),
    ]);
  });
});
