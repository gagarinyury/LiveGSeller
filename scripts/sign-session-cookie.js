#!/usr/bin/env node

require("dotenv-flow").config();

const { signValue } = require("../server/lib/crypto");

function main() {
  const sessionId = process.argv[2];

  if (!sessionId) {
    process.stderr.write(
      "Usage: node scripts/sign-session-cookie.js <session-id> [--header]\n"
    );
    process.exit(1);
  }

  const emitHeader = process.argv.includes("--header");
  const sessionSecret = process.env.APP_SESSION_SECRET;
  const cookieName = process.env.APP_SESSION_COOKIE_NAME || "ebay_live_session";

  if (!sessionSecret) {
    process.stderr.write("APP_SESSION_SECRET must be set.\n");
    process.exit(1);
  }

  const signed = signValue(sessionSecret, sessionId);
  const cookie = `${cookieName}=${encodeURIComponent(signed)}`;

  process.stdout.write(emitHeader ? `Cookie: ${cookie}\n` : `${cookie}\n`);
}

main();
