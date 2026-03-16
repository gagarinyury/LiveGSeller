function layout(title, body) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #101416;
        --panel: #172025;
        --text: #eef4f7;
        --muted: #9db0ba;
        --accent: #53b9ff;
        --accent-2: #8be28f;
        --border: #2d3d46;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: "IBM Plex Mono", "Space Mono", monospace;
        background:
          radial-gradient(circle at top right, rgba(83,185,255,0.12), transparent 25%),
          linear-gradient(180deg, var(--bg), #0b0f11);
        color: var(--text);
      }
      main {
        max-width: 860px;
        margin: 0 auto;
        padding: 40px 20px 80px;
      }
      .panel {
        background: linear-gradient(180deg, rgba(23,32,37,0.98), rgba(15,20,22,0.98));
        border: 1px solid var(--border);
        border-radius: 24px;
        padding: 24px;
        margin-bottom: 18px;
      }
      h1, h2 { margin: 0 0 12px; }
      p, li { color: var(--muted); line-height: 1.6; }
      code, pre {
        font-family: inherit;
        background: #0c1215;
        border: 1px solid #24323a;
        border-radius: 12px;
      }
      code { padding: 2px 6px; }
      pre { padding: 14px; overflow: auto; }
      a { color: var(--accent); }
      .ok { color: var(--accent-2); }
      .meta { font-size: 0.92rem; }
    </style>
  </head>
  <body>
    <main>${body}</main>
  </body>
</html>`;
}

function renderHome(config) {
  return layout(
    "eBay Auth Backend",
    `
      <section class="panel">
        <h1>eBay OAuth Backend</h1>
        <p>This backend handles OAuth, token storage, policy pages, and future tool APIs for the live listing assistant.</p>
        <p class="meta">Configured callback URL: <code>${config.callbackUrl}</code></p>
        <p class="meta">Configured eBay redirect URI name (RuName): <code>${config.ebay.redirectUriName}</code></p>
      </section>
      <section class="panel">
        <h2>Available routes</h2>
        <ul>
          <li><a href="/auth/ebay/start">/auth/ebay/start</a></li>
          <li><a href="${config.callbackPath}">${config.callbackPath}</a></li>
          <li><a href="/privacy">/privacy</a></li>
          <li><a href="/terms">/terms</a></li>
          <li><a href="/api/health">/api/health</a></li>
          <li><a href="/api/oauth/ebay/status">/api/oauth/ebay/status</a></li>
          <li><a href="/api/onboarding/status">/api/onboarding/status</a></li>
          <li><a href="/api/onboarding/defaults">/api/onboarding/defaults</a></li>
          <li><code>POST /api/media/listing-photos</code></li>
          <li><code>GET /media/listing-photos/:assetName</code></li>
          <li><code>POST /api/oauth/ebay/disconnect</code></li>
          <li><code>POST /api/onboarding/defaults</code></li>
          <li><code>POST /api/gemini/session</code></li>
          <li><a href="/api/tools/ebay/connectivity">/api/tools/ebay/connectivity</a></li>
          <li><code>POST /api/tools/suggest-ebay-category</code></li>
          <li><code>POST /api/tools/get-required-item-specifics</code></li>
          <li><code>POST /api/tools/estimate-market-price</code></li>
          <li><code>POST /api/tools/update-listing-draft</code></li>
          <li><code>POST /api/tools/validate-listing-draft</code></li>
          <li><code>POST /api/tools/publish-listing</code></li>
          <li><a href="/api/listing-draft/template">/api/listing-draft/template</a></li>
        </ul>
      </section>
    `
  );
}

function renderPrivacy() {
  return layout(
    "Privacy Policy",
    `
      <section class="panel">
        <h1>Privacy Policy</h1>
        <p>This application stores only the minimum data required to authenticate with eBay and create listing drafts.</p>
        <p>OAuth tokens are stored securely on the server side and must never be exposed to the browser. Listing data is processed to assist users with creating and validating eBay listings.</p>
        <p>For production, this page should be updated with your company identity, contact email, retention policy, and deletion instructions.</p>
      </section>
    `
  );
}

function renderTerms() {
  return layout(
    "Terms of Service",
    `
      <section class="panel">
        <h1>Terms of Service</h1>
        <p>This service is intended to assist users with drafting and publishing eBay listings. Users remain responsible for the accuracy, legality, and completeness of all listing content before publication.</p>
        <p>Production use should add operator identity, support contacts, limitation of liability language, and marketplace-specific compliance terms.</p>
      </section>
    `
  );
}

function renderAuthResult({ title, message, details, ok }) {
  return layout(
    title,
    `
      <section class="panel">
        <h1>${title}</h1>
        <p class="${ok ? "ok" : ""}">${message}</p>
        ${details ? `<pre>${details}</pre>` : ""}
        <p><a href="/">Back to backend home</a></p>
      </section>
    `
  );
}

function renderAuthRedirect({ title, message, redirectTo }) {
  const safeRedirectTo = JSON.stringify(String(redirectTo || "/"));

  return layout(
    title,
    `
      <section class="panel">
        <h1>${title}</h1>
        <p class="ok">${message}</p>
        <p>You should be returned to the app automatically. If nothing happens, use the button below.</p>
        <p><a href=${safeRedirectTo} style="display:inline-block;padding:12px 16px;border:1px solid var(--border);border-radius:14px;text-decoration:none;">Return to app</a></p>
      </section>
      <script>
        window.setTimeout(function () {
          window.location.replace(${safeRedirectTo});
        }, 120);
      </script>
    `
  );
}

module.exports = {
  renderAuthResult,
  renderAuthRedirect,
  renderHome,
  renderPrivacy,
  renderTerms,
};
