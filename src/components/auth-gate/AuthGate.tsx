import { BACKEND_URL } from "../../lib/app-config";
import "./auth-gate.scss";

type AuthGateProps = {
  authError?: string | null;
  connectUrl: string;
};

export default function AuthGate({ authError, connectUrl }: AuthGateProps) {
  return (
    <main className="auth-gate">
      <section className="auth-gate__hero">
        <p className="auth-gate__eyebrow">AI eBay Seller</p>
        <h1>Show the item. Speak naturally. Publish faster.</h1>
        <p className="auth-gate__body">
          Connect your eBay seller account to unlock live camera-assisted item
          recognition, guided listing interviews, pricing help, and structured
          draft generation.
        </p>
        <div className="auth-gate__actions">
          <a className="auth-gate__primary" href={connectUrl}>
            Connect eBay
          </a>
          <a className="auth-gate__secondary" href={`${BACKEND_URL}/privacy`}>
            Privacy
          </a>
        </div>
        <p className="auth-gate__trust">
          Secure server-side eBay OAuth. Seller tokens stay on the backend.
        </p>
        {authError ? <p className="auth-gate__error">{authError}</p> : null}
      </section>

      <section className="auth-gate__grid">
        <article className="auth-gate__card">
          <h2>Live multimodal seller workflow</h2>
          <p>
            Use voice and camera together so the assistant can identify an item,
            ask follow-up questions, and keep the listing draft moving without
            breaking the conversation.
          </p>
        </article>

        <article className="auth-gate__card">
          <h2>Smarter listing prep</h2>
          <p>
            We are wiring in category lookup, pricing guidance, item specifics,
            and validation so the JSON draft on screen becomes the real source
            of truth.
          </p>
        </article>

        <article className="auth-gate__card auth-gate__card--accent">
          <h2>Built for fast eBay ops</h2>
          <p>
            The goal is simple: less manual form work, better quality listings,
            and safer publish flows with explicit confirmation before anything
            hits the marketplace.
          </p>
        </article>
      </section>
    </main>
  );
}
