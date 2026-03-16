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
        <p className="auth-gate__eyebrow">LiveGSeller</p>
        <span className="auth-gate__kicker">Phone-ready listing workflow</span>
        <h1>Connect eBay and start listing from your camera.</h1>
        <p className="auth-gate__body">
          Use live camera, voice, and backend tools to build drafts, attach
          photos, upload images from your device, and confirm publish actions
          safely.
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
          Secure server-side eBay OAuth. Tokens stay on the backend and this
          browser gets its own seller session.
        </p>
        {authError ? <p className="auth-gate__error">{authError}</p> : null}
        <ul className="auth-gate__bullets" aria-label="What unlocks after connect">
          <li>Live listing interview</li>
          <li>Camera photo capture</li>
          <li>Safer publish confirmation</li>
        </ul>
      </section>

      <section className="auth-gate__grid">
        <article className="auth-gate__card">
          <h2>Show the item</h2>
          <p>
            Start from camera and voice so the assistant can identify the item
            and keep a real draft moving on screen.
          </p>
        </article>

        <article className="auth-gate__card">
          <h2>Capture clean photos</h2>
          <p>
            Use the live camera, switch lenses, take explicit listing photos,
            and attach them straight to the current draft.
          </p>
        </article>

        <article className="auth-gate__card auth-gate__card--accent">
          <h2>Confirm before side effects</h2>
          <p>
            Publish, revise, and end-listing actions stay confirmation-gated so
            nothing hits eBay by surprise.
          </p>
        </article>
      </section>
    </main>
  );
}
