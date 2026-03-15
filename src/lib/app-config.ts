const DEFAULT_GEMINI_MODEL = "models/gemini-2.5-flash-native-audio-latest";

export const GEMINI_MODEL =
  process.env.REACT_APP_GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
