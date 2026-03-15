import { BACKEND_URL, GEMINI_MODEL } from "./lib/app-config";

test("frontend app config stays defined", () => {
  expect(BACKEND_URL).toBeTruthy();
  expect(GEMINI_MODEL).toMatch(/gemini/i);
});
