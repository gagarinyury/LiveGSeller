import { render, screen } from "@testing-library/react";
import ToolTrace from "./ToolTrace";

test("renders backend-confirmed planner and trace data", () => {
  render(
    <ToolTrace
      traceId="trace-1"
      plannerSummary={{
        draftId: "draft-1",
        knownFacts: {
          title: "Apple MacBook Air M4",
          categoryId: "111422",
          condition: "used_excellent",
          price: null,
          description: null,
          itemSpecificKeys: ["Marque"],
          photoCount: 1,
        },
        validation: {
          valid: false,
          recommendedStatus: "draft",
          missingFields: ["price"],
          missingAspectNames: ["Taille d'écran"],
          warnings: [],
        },
        requiredAspectNames: ["Marque", "Taille d'écran"],
        allowedConditionValues: ["used_excellent"],
        allowedNextTools: ["estimate_market_price"],
        sellerReadiness: {
          connected: true,
          completed: true,
        },
      }}
      plannerOutput={{
        draftPatch: {},
        nextQuestion: "What price do you want to list it for?",
        toolIntent: {
          toolName: "estimate_market_price",
          args: {
            query: "Apple MacBook Air M4",
          },
        },
        reasonSummary: "Planner selected the pricing step.",
        doneForNow: false,
      }}
      traceEvents={[
        {
          eventId: "event-1",
          traceId: "trace-1",
          sessionId: "session-1",
          sellerKey: "seller-1",
          draftId: "draft-1",
          functionCallId: "fc-1",
          toolName: "estimate_market_price",
          eventType: "tool_succeeded",
          status: "succeeded",
          source: "backend_runtime",
          payload: {
            result: {
              suggestedPrice: 699,
            },
          },
          error: null,
          timestamp: "2026-03-16T10:00:00.000Z",
        },
      ]}
    />
  );

  expect(screen.getByText(/Trace: trace-1/i)).toBeInTheDocument();
  expect(
    screen.getByText(/Planner next question: What price do you want to list it for\?/i)
  ).toBeInTheDocument();
  expect(screen.getByText(/Planner tool intent: estimate_market_price/i)).toBeInTheDocument();
  expect(screen.getByText(/tool_succeeded/i)).toBeInTheDocument();
  expect(screen.getAllByText(/estimate_market_price/i)).toHaveLength(2);
  expect(screen.getByText(/699/i)).toBeInTheDocument();
});
