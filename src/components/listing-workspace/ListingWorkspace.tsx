import { Modality } from "@google/genai";
import { memo, useEffect } from "react";
import { useLiveAPIContext } from "../../contexts/LiveAPIContext";
import "./listing-workspace.scss";

const draftShape = `{
  "itemType": null,
  "title": "",
  "condition": null,
  "price": null,
  "quantity": 1,
  "categoryId": null,
  "itemSpecifics": {},
  "photos": [],
  "description": "",
  "shipping": {},
  "status": "draft"
}`;

function ListingWorkspaceComponent() {
  const { setConfig } = useLiveAPIContext();

  useEffect(() => {
    setConfig({
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
      },
      systemInstruction: {
        parts: [
          {
            text: "You are a live eBay listing assistant. Use camera, voice, and text context to help the user identify an item and collect listing details. Ask concise follow-up questions one at a time. Do not pretend to publish or validate with eBay yet because backend tools are not connected. When information is uncertain, explicitly ask for confirmation.",
          },
        ],
      },
      tools: [{ googleSearch: {} }],
    });
  }, [setConfig]);

  return (
    <section className="listing-workspace">
      <div className="listing-workspace__hero">
        <p className="listing-workspace__eyebrow">eBay Live Flow</p>
        <h1>Talk, inspect, draft, confirm.</h1>
        <p className="listing-workspace__body">
          This replaces the Altair demo. The backend now exposes seller setup,
          taxonomy, pricing, draft update, and validation endpoints. The next
          step is wiring those backend capabilities into Gemini tools and the
          visible draft UI.
        </p>
      </div>

      <div className="listing-workspace__grid">
        <article className="listing-card">
          <h2>Current Objective</h2>
          <ul>
            <li>Identify the product from camera and voice.</li>
            <li>Collect the missing listing specifics step by step.</li>
            <li>Keep a canonical JSON draft visible on screen.</li>
          </ul>
        </article>

        <article className="listing-card">
          <h2>Backend Tools Next</h2>
          <ul>
            <li>`suggest_ebay_category`</li>
            <li>`get_required_item_specifics`</li>
            <li>`estimate_market_price`</li>
            <li>`update_listing_draft`</li>
            <li>`validate_listing_draft`</li>
            <li>`publish_listing`</li>
          </ul>
        </article>

        <article className="listing-card listing-card--json">
          <h2>Target Draft Shape</h2>
          <pre>{draftShape}</pre>
        </article>

        <article className="listing-card">
          <h2>Why Zod Lives in Backend</h2>
          <ul>
            <li>We own the contract, not the model.</li>
            <li>Tool arguments must be validated before touching eBay.</li>
            <li>Publish must be blocked until the draft is schema-valid.</li>
          </ul>
        </article>
      </div>
    </section>
  );
}

export default memo(ListingWorkspaceComponent);
