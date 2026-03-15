const crypto = require("crypto");

function getAesKey(secret) {
  return crypto.createHash("sha256").update(secret).digest();
}

function encryptJson(value, secret) {
  const iv = crypto.randomBytes(12);
  const key = getAesKey(secret);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify(value);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

function decryptJson(payload, secret) {
  const raw = Buffer.from(payload, "base64url");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const encrypted = raw.subarray(28);
  const key = getAesKey(secret);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext);
}

function createSignedState(secret, payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", getAesKey(secret))
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${signature}`;
}

function verifySignedState(secret, state) {
  const [encoded, signature] = state.split(".");
  if (!encoded || !signature) {
    throw new Error("Malformed OAuth state");
  }
  const expected = crypto
    .createHmac("sha256", getAesKey(secret))
    .update(encoded)
    .digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    throw new Error("Invalid OAuth state signature");
  }
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
}

module.exports = {
  createSignedState,
  decryptJson,
  encryptJson,
  verifySignedState,
};
