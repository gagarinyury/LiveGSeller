const DEFAULT_GEMINI_MODEL =
  "models/gemini-2.5-flash-native-audio-preview-12-2025";
const DEFAULT_BACKEND_URL =
  process.env.NODE_ENV === "production"
    ? typeof window !== "undefined"
      ? window.location.origin
      : ""
    : "http://localhost:8080";

export const GEMINI_MODEL =
  process.env.REACT_APP_GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
export const GEMINI_API_VERSION = "v1alpha";
export const AUTH_DEBUG_ENABLED = process.env.REACT_APP_AUTH_DEBUG === "true";
export const BACKEND_URL =
  process.env.REACT_APP_BACKEND_URL || DEFAULT_BACKEND_URL;
