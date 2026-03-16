const test = require("node:test");
const assert = require("node:assert/strict");

const { renderAuthRedirect } = require("../server/views");

test("renderAuthRedirect includes client-side redirect and fallback link", () => {
  const html = renderAuthRedirect({
    title: "eBay connected",
    message: "Returning to app.",
    redirectTo: "https://example.com/app",
  });

  assert.match(html, /eBay connected/);
  assert.match(html, /Returning to app\./);
  assert.match(html, /window\.location\.replace\("https:\/\/example\.com\/app"\)/);
  assert.match(html, /href="https:\/\/example\.com\/app"/);
});
